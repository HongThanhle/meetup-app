import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  Alert,
  Linking,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import {
  getRouteToSuggestion,
  getSuggestions,
  castVote,
  getVoteResults,
  finalizeMeetupPlace,
  reverseGeocode,
  updateGroupPlaceCategories,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, spacing, radius, typography, shadow } from '../theme/theme';

const COLLAPSED_SUGGESTION_COUNT = 3;
const EMPTY_SUGGESTIONS = [];

function getTravelModeLabel(travelMode) {
  if (travelMode === 'drive' || travelMode === 'drive-fallback') return 'Ô tô';
  if (travelMode === 'walk') return 'Đi bộ';
  if (travelMode === 'scooter') return 'Xe tay ga';
  return 'Xe máy';
}

function formatTravelDuration(durationSeconds) {
  return `~${Math.max(1, Math.round(durationSeconds / 60))} phút`;
}

const serializeForHtml = (value) => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

function createMapHtml(data) {
  const mapData = serializeForHtml({
    centroid: data.centroid,
    viewerLocation: data.viewerLocation || null,
    suggestions: data.suggestions.map((place, index) => ({
      id: String(place.id),
      name: place.name,
      address: place.address || '',
      lat: place.lat,
      lng: place.lng,
      rank: index + 1,
    })),
  });

  return `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
    <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css">
    <style>
      html, body, #map { width: 100%; height: 100%; margin: 0; background: #f1eae0; }
      .leaflet-control-attribution {
        font: 8px/1.2 sans-serif;
        padding: 2px 5px !important;
        background: rgba(255, 255, 255, .78) !important;
      }
      .place-pin {
        width: 24px; height: 24px; border: 2px solid white; border-radius: 50%;
        background: #be6a43; color: white; display: flex; align-items: center;
        justify-content: center; font: 700 12px sans-serif; box-shadow: 0 2px 5px #0005;
      }
      .place-pin.selected { background: #4a3428; transform: scale(1.2); }
      .place-cluster {
        display: flex; align-items: center; justify-content: center; width: 42px; height: 42px;
        border: 3px solid rgba(190, 106, 67, .28); border-radius: 50%;
        background: #be6a43; color: #fff; font: 700 13px sans-serif;
        box-shadow: 0 2px 7px #0004;
      }
      .center-pin {
        width: 18px; height: 18px; border: 3px solid white; border-radius: 50%;
        background: #3978c5; box-shadow: 0 1px 5px #0007;
      }
      #map-error {
        display: none; position: absolute; z-index: 1000; bottom: 8px; left: 8px; right: 8px;
        padding: 8px 12px; border: 1px solid #e8ded2; border-radius: 10px;
        background: rgba(255, 255, 255, .96); color: #4a3428;
        font: 12px/1.4 sans-serif; text-align: center; box-shadow: 0 2px 8px #0002;
      }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <div id="map-error">Không tải được bản đồ từ các máy chủ bản đồ. Kiểm tra Internet trên điện thoại rồi thử lại.</div>
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
      onerror="document.getElementById('map-error').style.display='block'"></script>
    <script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>
    <script>
      if (window.L) {
        const data = ${mapData};
        const map = L.map('map', { zoomControl: true });
        map.createPane('routePane');
        map.getPane('routePane').style.zIndex = 650;
        map.getPane('routePane').style.pointerEvents = 'none';
        map.attributionControl.setPrefix(false);
        const markerById = {};
        const placeById = {};
        let selectedRoutePlaceId = null;
        const selectedRouteOutline = L.polyline([], {
          color: '#fff',
          weight: 8,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round',
          pane: 'routePane',
        });
        const selectedRouteLine = L.polyline([], {
          color: '#3978c5',
          weight: 5,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round',
          pane: 'routePane',
        });
        const viewerLocationMarker = data.viewerLocation
          ? L.circleMarker([data.viewerLocation.lat, data.viewerLocation.lng], {
            radius: 6,
            color: '#fff',
            weight: 2,
            fillColor: '#3978c5',
            fillOpacity: 1,
          })
          : null;
        const markerClusterGroup = typeof L.markerClusterGroup === 'function'
          ? L.markerClusterGroup({
            maxClusterRadius: 48,
            showCoverageOnHover: false,
            spiderfyOnMaxZoom: true,
            zoomToBoundsOnClick: true,
            iconCreateFunction: (cluster) => L.divIcon({
              className: '',
              html: '<div class="place-cluster">' + cluster.getChildCount() + '</div>',
              iconSize: [48, 48],
              iconAnchor: [24, 24],
            }),
          })
          : null;
        let visibleTiles = 0;
        let tileErrorCount = 0;
        let tileSourceIndex = 0;
        let activeTileLayer = null;
        let tileLoadTimer;
        const createPlaceIcon = (place, selected = false) => L.divIcon({
          className: '',
          html: '<div class="place-pin' + (selected ? ' selected' : '') + '">' + place.rank + '</div>',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const errorBanner = document.getElementById('map-error');
        const showError = () => { errorBanner.style.display = 'block'; };
        const hideError = () => { errorBanner.style.display = 'none'; };
        const tileSources = [
          {
            url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            options: {
              maxZoom: 19,
              attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
            },
          },
          {
            url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
            options: {
              maxZoom: 19,
              attribution: 'Tiles &copy; Esri &mdash; Sources: Esri, HERE, Garmin, USGS, Intermap, and OpenStreetMap contributors',
            },
          },
        ];
        const onTileLoad = () => {
          visibleTiles += 1;
          hideError();
          clearTimeout(tileLoadTimer);
        };
        const tryNextTileSource = () => {
          clearTimeout(tileLoadTimer);
          if (activeTileLayer) map.removeLayer(activeTileLayer);
          visibleTiles = 0;
          tileErrorCount = 0;
          const source = tileSources[tileSourceIndex];
          tileSourceIndex += 1;
          if (!source) {
            showError();
            return;
          }
          activeTileLayer = L.tileLayer(source.url, source.options);
          activeTileLayer.on('tileload', onTileLoad);
          activeTileLayer.on('tileerror', () => {
            tileErrorCount += 1;
            if (tileErrorCount >= 3 && visibleTiles === 0) tryNextTileSource();
          });
          activeTileLayer.addTo(map);
          tileLoadTimer = setTimeout(() => {
            if (visibleTiles === 0) tryNextTileSource();
          }, 8000);
        };
        tryNextTileSource();

        const centerMarker = L.marker([data.centroid.lat, data.centroid.lng], {
          icon: L.divIcon({ className: '', html: '<div class="center-pin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
        }).addTo(map);
        const centerLabel = document.createElement('strong');
        centerLabel.textContent = 'Điểm trung tâm của nhóm';
        centerMarker.bindPopup(centerLabel);

        data.suggestions.forEach((place) => {
          const marker = L.marker([place.lat, place.lng], {
            icon: createPlaceIcon(place),
          });
          const popup = document.createElement('div');
          const name = document.createElement('strong');
          name.textContent = place.name;
          popup.appendChild(name);
          if (place.address) {
            const address = document.createElement('div');
            address.textContent = place.address;
            popup.appendChild(address);
          }
          marker.bindPopup(popup);
          marker.on('click', () => {
            window.selectPlace(place.id);
          });
          markerById[place.id] = marker;
          placeById[place.id] = place;
          if (markerClusterGroup) {
            markerClusterGroup.addLayer(marker);
          } else {
            marker.addTo(map);
          }
        });
        if (markerClusterGroup) {
          markerClusterGroup.addTo(map);
        }

        const points = [[data.centroid.lat, data.centroid.lng], ...data.suggestions.map((place) => [place.lat, place.lng])];
        if (data.viewerLocation) {
          points.push([data.viewerLocation.lat, data.viewerLocation.lng]);
        }
        const fitAllPoints = () => {
          map.invalidateSize();
          if (points.length > 1) {
            map.fitBounds(points, { padding: [32, 32], maxZoom: 16 });
          } else {
            map.setView(points[0], 15);
          }
        };
        setTimeout(fitAllPoints, 250);

        window.selectPlace = (placeId, notify = true) => {
          const marker = markerById[String(placeId)];
          const place = placeById[String(placeId)];
          if (marker && place) {
            selectedRouteOutline.setLatLngs([]);
            selectedRouteLine.setLatLngs([]);
            const openSelectedMarker = () => {
              marker.setIcon(createPlaceIcon(place, true));
              if (data.viewerLocation) {
                viewerLocationMarker.addTo(map);
              }
              if (selectedRoutePlaceId !== String(place.id)) {
                map.setView(marker.getLatLng(), 17, { animate: true });
              }
              setTimeout(() => marker.openPopup(), 250);
              if (notify) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'select', id: place.id }));
              }
            };
            if (markerClusterGroup) {
              markerClusterGroup.zoomToShowLayer(marker, openSelectedMarker);
            } else {
              openSelectedMarker();
            }
          }
        };
        const sendRouteStatus = (message) => {
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify(message));
          }
        };
        window.showRoute = (placeId, coordinates) => {
          if (!placeById[String(placeId)] || !Array.isArray(coordinates) || coordinates.length < 2) {
            sendRouteStatus({
              type: 'route-render-error',
              id: String(placeId),
              reason: 'Tuyến trả về không khớp địa điểm đã chọn.',
            });
            return;
          }
          try {
            const routeLatLngs = [];
            coordinates.forEach(([lng, lat]) => {
              if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
                throw new Error('Tọa độ tuyến đường nằm ngoài phạm vi bản đồ.');
              }
              const previousPoint = routeLatLngs[routeLatLngs.length - 1];
              if (!previousPoint || previousPoint[0] !== lat || previousPoint[1] !== lng) {
                routeLatLngs.push([lat, lng]);
              }
            });
            if (routeLatLngs.length < 2) {
              throw new Error('Tuyến đường không đủ điểm để hiển thị.');
            }
            selectedRoutePlaceId = String(placeId);
            selectedRouteOutline.setLatLngs(routeLatLngs).addTo(map);
            selectedRouteLine.setLatLngs(routeLatLngs).addTo(map);
            selectedRouteOutline.bringToFront();
            selectedRouteLine.bringToFront();
            map.invalidateSize();
            map.fitBounds(selectedRouteLine.getBounds(), {
              padding: [40, 40],
              maxZoom: 16,
              animate: true,
            });
            requestAnimationFrame(() => {
              sendRouteStatus({
                type: 'route-rendered',
                id: String(placeId),
                pointCount: routeLatLngs.length,
              });
            });
          } catch (error) {
            sendRouteStatus({
              type: 'route-render-error',
              id: String(placeId),
              reason: error.message || 'Không thể vẽ tuyến lên bản đồ.',
            });
          }
        };
        window.clearRoute = () => {
          selectedRoutePlaceId = null;
          selectedRouteOutline.setLatLngs([]);
          selectedRouteLine.setLatLngs([]);
        };
      } else {
        document.getElementById('map-error').style.display = 'block';
      }
    </script>
  </body>
</html>`;
}

export default function SuggestionScreen({ route }) {
  const { groupId } = route.params;
  const { token, user } = useAuth();
  const [data, setData] = useState(null);
  const dataRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState(null);
  const [selectedSuggestionType, setSelectedSuggestionType] = useState('all');
  const [suggestionsExpanded, setSuggestionsExpanded] = useState(false);
  const [selectedRouteSummary, setSelectedRouteSummary] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState(null);
  const [routeRendered, setRouteRendered] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [voteData, setVoteData] = useState(null);
  const [draftPlaceCategories, setDraftPlaceCategories] = useState(null);
  const [placeCategoriesLocked, setPlaceCategoriesLocked] = useState(false);
  const [categoriesExpanded, setCategoriesExpanded] = useState(true);
  const [savingCategories, setSavingCategories] = useState(false);
  const [voting, setVoting] = useState(false);
  const [finalizingPlaceId, setFinalizingPlaceId] = useState(null);
  const [centroidAddress, setCentroidAddress] = useState(null);
  const selectedRouteRef = useRef(null);
  const mapRef = useRef(null);
  const routeRequestRef = useRef(0);
  const suggestions = data?.suggestions || EMPTY_SUGGESTIONS;
  const suggestionTypes = useMemo(
    () => [...new Set(suggestions.map((place) => place.type).filter(Boolean))],
    [suggestions]
  );
  const filteredSuggestions = useMemo(
    () => selectedSuggestionType === 'all'
      ? suggestions
      : suggestions.filter((place) => place.type === selectedSuggestionType),
    [selectedSuggestionType, suggestions]
  );
  const mapHtml = useMemo(
    () => (data ? createMapHtml({ ...data, suggestions: filteredSuggestions }) : ''),
    [data, filteredSuggestions]
  );
  const mapSource = useMemo(() => ({
    html: mapHtml,
    baseUrl: 'https://www.openstreetmap.org/',
  }), [mapHtml]);

  const fetchSuggestions = useCallback(async () => {
    if (dataRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setMapReady(false);
    try {
      const result = await getSuggestions(token, groupId);
      dataRef.current = result;
      setData(result);
      setDraftPlaceCategories(result.placeCategories || []);
      setPlaceCategoriesLocked(Boolean(result.placeCategoriesLocked));
      setSuggestionsError(null);
    } catch (err) {
      setSuggestionsError(
        err.response?.data?.error || 'Không lấy được gợi ý. Kiểm tra kết nối hoặc thử lại sau.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, groupId]);

  const fetchVoteResults = useCallback(async () => {
    try {
      const result = await getVoteResults(token, groupId);
      setVoteData(result);
      setPlaceCategoriesLocked(Boolean(result.placeCategoriesLocked));
    } catch (err) {
      // bỏ qua lỗi polling, không làm phiền user
    }
  }, [token, groupId]);

  useFocusEffect(
    useCallback(() => {
      fetchSuggestions();
    }, [fetchSuggestions])
  );

  useFocusEffect(
    useCallback(() => {
      fetchVoteResults();
      const interval = setInterval(fetchVoteResults, 4000);
      return () => clearInterval(interval);
    }, [fetchVoteResults])
  );

  useEffect(() => {
    if (placeCategoriesLocked && data?.placeCategories) {
      setDraftPlaceCategories(data.placeCategories);
    }
  }, [placeCategoriesLocked, data?.placeCategories]);

  useEffect(() => {
    if (placeCategoriesLocked || (data && !data.canEditPlaceCategories)) {
      setCategoriesExpanded(false);
    }
  }, [placeCategoriesLocked, data?.canEditPlaceCategories]);

  // Hiện địa chỉ thật cho điểm trung tâm thay vì toạ độ thô
  useEffect(() => {
    if (!data?.centroid) {
      setCentroidAddress(null);
      return;
    }
    reverseGeocode(token, { lat: data.centroid.lat, lng: data.centroid.lng })
      .then((res) => setCentroidAddress(res.address))
      .catch(() => setCentroidAddress(null)); // thất bại thì vẫn còn toạ độ để hiện
  }, [data?.centroid, token]);

  const selectPlace = (place) => {
    const placeId = String(place.id);
    const placeIndex = data?.suggestions.findIndex(
      (suggestion) => String(suggestion.id) === placeId
    ) ?? -1;
    if (placeIndex >= COLLAPSED_SUGGESTION_COUNT) {
      setSuggestionsExpanded(true);
    }
    setSelectedPlaceId(placeId);
    loadRouteForPlace(placeId);
    if (mapReady) {
      mapRef.current?.injectJavaScript(`window.selectPlace && window.selectPlace(${serializeForHtml(placeId)}, false); true;`);
    }
  };

  const loadRouteForPlace = async (placeId) => {
    const place = data?.suggestions.find((suggestion) => String(suggestion.id) === placeId);
    if (!place) {
      return;
    }
    const requestId = routeRequestRef.current + 1;
    routeRequestRef.current = requestId;
    selectedRouteRef.current = null;
    setRouteLoading(false);
    setRouteError(null);
    setRouteRendered(false);
    setSelectedRouteSummary(null);
    mapRef.current?.injectJavaScript('window.clearRoute && window.clearRoute(); true;');

    if (!data?.viewerLocation) {
      setRouteError('Hãy chia sẻ vị trí của bạn trong nhóm để xem tuyến đường.');
      Alert.alert('Chưa có vị trí của bạn', 'Hãy gửi vị trí trong nhóm để xem đường đi tới địa điểm này.');
      return;
    }

    setRouteLoading(true);

    try {
      const routeResult = await getRouteToSuggestion(token, groupId, {
        lat: place.lat,
        lng: place.lng,
      });

      if (requestId !== routeRequestRef.current) {
        return;
      }

      if (
        !Array.isArray(routeResult.coordinates)
        || routeResult.coordinates.length < 2
        || !routeResult.coordinates.every((point) => (
          Array.isArray(point)
          && Number.isFinite(point[0])
          && Number.isFinite(point[1])
        ))
        || !Number.isFinite(routeResult.distanceMeters)
        || !Number.isFinite(routeResult.durationSeconds)
      ) {
        throw new Error('Dịch vụ chỉ đường trả về dữ liệu tuyến không hợp lệ.');
      }

      const coordinates = serializeForHtml(routeResult.coordinates);
      selectedRouteRef.current = { placeId, coordinates };
      setSelectedRouteSummary({
        distanceMeters: routeResult.distanceMeters,
        durationSeconds: routeResult.durationSeconds,
        travelMode: routeResult.travelMode,
      });
      setRouteLoading(false);
      if (mapReady) {
        mapRef.current?.injectJavaScript(
          `if (window.showRoute) { window.showRoute(${serializeForHtml(placeId)}, ${coordinates}); } else if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'route-render-error', id: ${serializeForHtml(placeId)}, reason: 'Bản đồ chưa sẵn sàng để vẽ tuyến.' })); } true;`
        );
      }
    } catch (err) {
      if (requestId !== routeRequestRef.current) {
        return;
      }

      mapRef.current?.injectJavaScript('window.clearRoute && window.clearRoute(); true;');
      setSelectedRouteSummary(null);
      setRouteLoading(false);
      setRouteError(err.response?.data?.error || err.message || 'Không thể tải tuyến đường.');
      Alert.alert(
        'Không tìm được đường đi',
        err.response?.data?.error || 'Dịch vụ chỉ đường tạm thời không khả dụng.'
      );
    }
  };

  const handleMapMessage = (event) => {
    try {
      const message = JSON.parse(event.nativeEvent.data);
      if (message.type === 'route-rendered') {
        if (String(message.id) === selectedPlaceId) {
          setRouteRendered(true);
          setRouteError(null);
        }
        return;
      }
      if (message.type === 'route-render-error') {
        if (String(message.id) === selectedPlaceId) {
          setRouteRendered(false);
          setRouteError(message.reason || 'Không thể vẽ tuyến lên bản đồ.');
          setSelectedRouteSummary(null);
        }
        return;
      }
      if (message.type === 'select') {
        const placeId = String(message.id);
        const placeIndex = data?.suggestions.findIndex(
          (suggestion) => String(suggestion.id) === placeId
        ) ?? -1;
        if (placeIndex >= COLLAPSED_SUGGESTION_COUNT) {
          setSuggestionsExpanded(true);
        }
        setSelectedPlaceId(placeId);
        loadRouteForPlace(placeId);
      }
    } catch (error) {
      Alert.alert('Lỗi bản đồ', 'Không đọc được sự kiện chọn địa điểm từ bản đồ.');
    }
  };

  // ---- Vote ----
  const handleVote = async (place) => {
    if (voteData?.finalizedPlace) return;
    setVoting(true);
    try {
      const result = await castVote(token, {
        groupId,
        placeId: String(place.id),
        placeName: place.name,
        lat: place.lat,
        lng: place.lng,
      });
      setVoteData(result);
      setPlaceCategoriesLocked(Boolean(result.placeCategoriesLocked));
    } catch (err) {
      Alert.alert('Lỗi', err.response?.data?.error || 'Không thể bình chọn, vui lòng thử lại.');
    } finally {
      setVoting(false);
    }
  };

  const togglePlaceCategory = (categoryId) => {
    if (!data?.canEditPlaceCategories || placeCategoriesLocked || savingCategories) {
      return;
    }

    const currentCategories = draftPlaceCategories || data.placeCategories || [];
    if (currentCategories.includes(categoryId)) {
      if (currentCategories.length === 1) {
        Alert.alert('Chọn ít nhất một loại', 'Danh sách gợi ý cần có ít nhất một loại địa điểm.');
        return;
      }
      setDraftPlaceCategories(currentCategories.filter((id) => id !== categoryId));
      return;
    }

    setDraftPlaceCategories([...currentCategories, categoryId]);
  };

  const handleSavePlaceCategories = async () => {
    if (!data?.canEditPlaceCategories || placeCategoriesLocked || savingCategories) {
      return;
    }

    setSavingCategories(true);
    try {
      const result = await updateGroupPlaceCategories(
        token,
        groupId,
        draftPlaceCategories || data.placeCategories
      );
      setDraftPlaceCategories(result.placeCategories);
      setPlaceCategoriesLocked(Boolean(result.placeCategoriesLocked));
      setCategoriesExpanded(false);
      await fetchSuggestions();
    } catch (err) {
      Alert.alert(
        'Không thể cập nhật loại địa điểm',
        err.response?.data?.error || 'Vui lòng thử lại.'
      );
    } finally {
      setSavingCategories(false);
    }
  };

  const handleFinalizePlace = (place) => {
    Alert.alert(
      'Chốt điểm hẹn?',
      `Chọn "${place.name}" làm điểm hẹn chính thức cho cả nhóm?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Chốt điểm hẹn',
          onPress: async () => {
            setFinalizingPlaceId(String(place.id));
            try {
              const result = await finalizeMeetupPlace(token, {
                groupId,
                placeId: String(place.id),
                placeName: place.name,
                lat: place.lat,
                lng: place.lng,
                address: place.address,
              });
              setVoteData((current) => ({
                ...current,
                finalizedPlace: result.finalizedPlace,
                canFinalize: false,
              }));
            } catch (err) {
              Alert.alert('Lỗi', err.response?.data?.error || 'Không thể chốt điểm hẹn.');
            } finally {
              setFinalizingPlaceId(null);
            }
          },
        },
      ]
    );
  };

  // ---- Xem ảnh/review trên Google Maps trước khi vote ----
  const handleViewOnGoogleMaps = (place) => {
    const query = encodeURIComponent(`${place.name} ${place.address || ''}`.trim());
    const url = `https://www.google.com/maps/search/?api=1&query=${query}`;
    const fallbackUrl = `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`;
    Linking.openURL(url).catch(() => Linking.openURL(fallbackUrl));
  };

  const handleOpenFinalizedPlace = async () => {
    const place = voteData?.finalizedPlace;
    if (!place) {
      return;
    }

    const query = Number.isFinite(place.lat) && Number.isFinite(place.lng)
      ? `${place.lat},${place.lng}`
      : `${place.name} ${place.address || ''}`.trim();

    try {
      await Linking.openURL(
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
      );
    } catch (err) {
      Alert.alert('Không mở được bản đồ', err.message || 'Vui lòng thử lại.');
    }
  };

  const myUserId = user?.id || user?._id;
  const visibleSuggestions = useMemo(
    () => suggestionsExpanded
      ? filteredSuggestions
      : filteredSuggestions.slice(0, COLLAPSED_SUGGESTION_COUNT),
    [filteredSuggestions, suggestionsExpanded]
  );
  const selectedCategories = draftPlaceCategories || data?.placeCategories || [];
  const selectedCategoryLabels = data?.availableCategories
    ?.filter((category) => selectedCategories.includes(category.id))
    .map((category) => category.label) || [];

  const selectSuggestionType = (type) => {
    setSelectedSuggestionType(type);
    setSuggestionsExpanded(false);
    setSelectedPlaceId(null);
    routeRequestRef.current += 1;
    selectedRouteRef.current = null;
    setSelectedRouteSummary(null);
    setRouteLoading(false);
    setRouteError(null);
    setRouteRendered(false);
  };

  useEffect(() => {
    if (
      selectedSuggestionType !== 'all'
      && !suggestionTypes.includes(selectedSuggestionType)
    ) {
      setSelectedSuggestionType('all');
    }
  }, [selectedSuggestionType, suggestionTypes]);

  useEffect(() => {
    const finalizedPlaceId = voteData?.finalizedPlace?.placeId;
    const finalizedPlaceIndex = suggestions.findIndex(
      (suggestion) => String(suggestion.id) === String(finalizedPlaceId)
    );
    if (finalizedPlaceIndex >= COLLAPSED_SUGGESTION_COUNT) {
      setSuggestionsExpanded(true);
    }
  }, [suggestions, voteData?.finalizedPlace?.placeId]);

  return (
    <View style={styles.container}>
      {data && (
        <View style={[styles.mapCard, styles.stickyMapCard, shadow]}>
          <WebView
            ref={mapRef}
            style={styles.map}
            originWhitelist={['*']}
            source={mapSource}
            javaScriptEnabled
            domStorageEnabled
            nestedScrollEnabled
            onLoadStart={() => {
              setMapReady(false);
              setRouteRendered(false);
            }}
            onLoadEnd={() => {
              setMapReady(true);
              if (selectedPlaceId) {
                mapRef.current?.injectJavaScript(`window.selectPlace && window.selectPlace(${serializeForHtml(selectedPlaceId)}, false); true;`);
              }
              if (selectedRouteRef.current) {
                const { placeId, coordinates } = selectedRouteRef.current;
                mapRef.current?.injectJavaScript(
                  `if (window.showRoute) { window.showRoute(${serializeForHtml(placeId)}, ${coordinates}); } else if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'route-render-error', id: ${serializeForHtml(placeId)}, reason: 'Không tải được chức năng vẽ tuyến của bản đồ.' })); } true;`
                );
              }
            }}
            onMessage={handleMapMessage}
            onError={() => Alert.alert('Lỗi bản đồ', 'Không tải được bản đồ. Kiểm tra kết nối Internet và thử lại.')}
          />
          {selectedPlaceId && (routeLoading || routeError || selectedRouteSummary) && (
            <View style={[styles.routeSummary, routeError && styles.routeSummaryError]}>
              {routeLoading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons
                  name={routeError ? 'alert-circle-outline' : 'navigate-outline'}
                  size={16}
                  color={routeError ? colors.danger : colors.primary}
                />
              )}
              <View style={styles.routeSummaryCopy}>
                {routeError ? (
                  <Text style={styles.routeSummaryErrorText}>{routeError}</Text>
                ) : routeLoading ? (
                  <Text style={styles.routeSummaryText}>Đang tìm tuyến đường...</Text>
                ) : selectedRouteSummary ? (
                  <>
                    <Text style={styles.routeSummaryText}>
                      {getTravelModeLabel(selectedRouteSummary.travelMode)}
                      {selectedRouteSummary.travelMode === 'drive-fallback' ? ' · tuyến dự phòng' : ''}
                      {' · '}{(selectedRouteSummary.distanceMeters / 1000).toFixed(1)} km
                      {' · '}~{Math.max(1, Math.round(selectedRouteSummary.durationSeconds / 60))} phút
                    </Text>
                    <Text style={styles.routeSummaryNote}>
                      {routeRendered
                        ? 'Ước tính theo tuyến đường · không gồm giao thông trực tiếp'
                        : 'Đã tìm thấy tuyến · đang hiển thị trên bản đồ'}
                    </Text>
                  </>
                ) : null}
              </View>
            </View>
          )}
        </View>
      )}

      <FlatList
        data={visibleSuggestions}
        extraData={[voteData, selectedPlaceId, voting, finalizingPlaceId]}
        keyExtractor={(item) => String(item.id)}
        style={styles.suggestionsList}
        contentContainerStyle={styles.suggestionsListContent}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        refreshControl={(
          <RefreshControl
            refreshing={refreshing}
            onRefresh={fetchSuggestions}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        )}
        ListHeaderComponent={(
          <View>
            {voteData?.finalizedPlace && (
              <View style={[styles.finalizedCard, shadow]}>
                <View style={styles.finalizedCardHeading}>
                  <View style={styles.finalizedIcon}>
                    <Ionicons name="checkmark" size={20} color="#fff" />
                  </View>
                  <View style={styles.finalizedCardTitle}>
                    <Text style={styles.finalizedEyebrow}>ĐIỂM HẸN ĐÃ CHỐT</Text>
                    <Text style={styles.finalizedName} numberOfLines={2}>
                      {voteData.finalizedPlace.name}
                    </Text>
                  </View>
                  <View style={styles.finalizedCheck}>
                    <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                  </View>
                </View>
                {voteData.finalizedPlace.address ? (
                  <Text style={styles.finalizedAddress} numberOfLines={2}>
                    {voteData.finalizedPlace.address}
                  </Text>
                ) : null}
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={handleOpenFinalizedPlace}
                  style={styles.finalizedMapButton}
                  activeOpacity={0.85}
                >
                  <Ionicons name="map-outline" size={17} color="#fff" />
                  <Text style={styles.finalizedMapButtonText}>Mở địa điểm trên bản đồ</Text>
                  <Ionicons name="arrow-forward" size={16} color="#fff" />
                </TouchableOpacity>
              </View>
            )}

            {data && (
              <View style={[styles.categoryCard, shadow]}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ expanded: categoriesExpanded }}
                  accessibilityLabel={
                    categoriesExpanded ? 'Thu gọn loại địa điểm' : 'Mở phần loại địa điểm'
                  }
                  style={styles.categoryHeader}
                  onPress={() => {
                    if (!placeCategoriesLocked && data.canEditPlaceCategories) {
                      setCategoriesExpanded((expanded) => !expanded);
                    }
                  }}
                  disabled={placeCategoriesLocked || !data.canEditPlaceCategories}
                  activeOpacity={0.8}
                >
                  <View style={styles.categoryHeadingCopy}>
                    <Text style={styles.categoryTitle}>Loại địa điểm</Text>
                    {!categoriesExpanded && (
                      <Text style={styles.categorySummary} numberOfLines={2}>
                        {selectedCategoryLabels.length > 0
                          ? selectedCategoryLabels.join(' · ')
                          : 'Chưa chọn loại địa điểm'}
                      </Text>
                    )}
                  </View>
                  <View style={styles.categoryHeaderAction}>
                    {placeCategoriesLocked ? (
                      <Ionicons name="lock-closed-outline" size={17} color={colors.textSecondary} />
                    ) : data.canEditPlaceCategories ? (
                      <>
                        {!categoriesExpanded && (
                          <Text style={styles.categoryEditLabel}>Chỉnh sửa</Text>
                        )}
                        <Ionicons
                          name={categoriesExpanded ? 'chevron-up' : 'chevron-down'}
                          size={18}
                          color={colors.primary}
                        />
                      </>
                    ) : (
                      <Ionicons name="people-outline" size={18} color={colors.textSecondary} />
                    )}
                  </View>
                </TouchableOpacity>

                {categoriesExpanded && (
                  <>
                    <Text style={styles.categoryDescription}>
                      {placeCategoriesLocked
                        ? 'Danh sách đã khóa vì nhóm đã bắt đầu bình chọn.'
                        : data.canEditPlaceCategories
                          ? 'Chọn loại phù hợp; cả nhóm xem cùng kết quả.'
                          : 'Trưởng nhóm chọn loại địa điểm cho cả nhóm.'}
                    </Text>
                    <View style={styles.categoryOptions}>
                      {data.availableCategories?.map((category) => {
                        const isSelected = selectedCategories.includes(category.id);
                        const isDisabled = !data.canEditPlaceCategories || placeCategoriesLocked || savingCategories;
                        return (
                          <TouchableOpacity
                            key={category.id}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: isSelected, disabled: isDisabled }}
                            style={[
                              styles.categoryChip,
                              isSelected && styles.categoryChipSelected,
                              isDisabled && styles.categoryChipDisabled,
                            ]}
                            onPress={() => togglePlaceCategory(category.id)}
                            disabled={isDisabled}
                            activeOpacity={0.8}
                          >
                            {isSelected && <Ionicons name="checkmark" size={14} color={colors.primary} />}
                            <Text style={[styles.categoryChipText, isSelected && styles.categoryChipTextSelected]}>
                              {category.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {data.canEditPlaceCategories && !placeCategoriesLocked && (
                      <TouchableOpacity
                        accessibilityRole="button"
                        style={[
                          styles.categorySaveButton,
                          savingCategories && styles.categorySaveButtonDisabled,
                        ]}
                        onPress={handleSavePlaceCategories}
                        disabled={savingCategories}
                        activeOpacity={0.85}
                      >
                        {savingCategories ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Text style={styles.categorySaveButtonText}>Áp dụng cho cả nhóm</Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </>
                )}
              </View>
            )}

            {loading && !data && (
              <ActivityIndicator style={{ marginTop: spacing.xl }} size="large" color={colors.primary} />
            )}

            {suggestionsError && data && (
              <View style={styles.warningBanner}>
                <Ionicons name="cloud-offline-outline" size={16} color={colors.danger} />
                <Text style={styles.warningText}>{suggestionsError} Đang hiển thị kết quả gần nhất.</Text>
              </View>
            )}

            {!loading && !data && suggestionsError && (
              <View style={styles.errorBlock}>
                <Ionicons name="cloud-offline-outline" size={40} color={colors.danger} />
                <Text style={styles.errorTitle}>Chưa tải được gợi ý</Text>
                <Text style={styles.errorText}>{suggestionsError}</Text>
                <TouchableOpacity style={styles.retryButton} onPress={fetchSuggestions} activeOpacity={0.85}>
                  <Ionicons name="refresh" size={16} color={colors.primary} />
                  <Text style={styles.retryText}>Thử lại</Text>
                </TouchableOpacity>
              </View>
            )}

            {data && (
              <>
                <View style={[styles.centroidCard, shadow]}>
                  <View style={styles.centroidIcon}>
                    <Ionicons name="locate" size={19} color={colors.accent} />
                  </View>
                  <View style={styles.centroidCopy}>
                    <Text style={styles.centroidLabel}>ĐIỂM TRUNG TÂM</Text>
                    <Text style={styles.centroidValue} numberOfLines={2}>
                      {centroidAddress || `${data.centroid.lat.toFixed(5)}, ${data.centroid.lng.toFixed(5)}`}
                    </Text>
                    <Text style={styles.centroidComparison}>
                      Tâm hình học Weiszfeld
                      {data.arithmeticCentroid
                        ? ` · Trung bình tọa độ: ${data.arithmeticCentroid.lat.toFixed(4)}, ${data.arithmeticCentroid.lng.toFixed(4)}`
                        : ''}
                    </Text>
                  </View>
                </View>

                <View style={styles.suggestionsHeading}>
                  <Text style={styles.suggestionsTitle}>Điểm hẹn gợi ý</Text>
                  <Text style={styles.suggestionsCount}>{filteredSuggestions.length}</Text>
                </View>
                <Text style={styles.searchRadiusHint}>
                  Tìm quanh điểm trung tâm trong bán kính {(data.searchRadiusMeters || 1500) / 1000} km.
                </Text>
                <Text style={styles.searchRadiusHint}>
                  Danh sách xếp từ gần đến xa theo khoảng cách từ tâm hình học; ETA từng người để bạn so sánh thêm.
                </Text>
                {suggestionTypes.length > 0 && (
                  <View style={styles.quickFilterSection}>
                    <Text style={styles.quickFilterLabel}>Lọc nhanh theo loại</Text>
                    <View style={styles.quickFilterOptions}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{ selected: selectedSuggestionType === 'all' }}
                        style={[
                          styles.quickFilterChip,
                          selectedSuggestionType === 'all' && styles.quickFilterChipActive,
                        ]}
                        onPress={() => selectSuggestionType('all')}
                      >
                        <Text style={[
                          styles.quickFilterText,
                          selectedSuggestionType === 'all' && styles.quickFilterTextActive,
                        ]}>
                          Tất cả · {suggestions.length}
                        </Text>
                      </TouchableOpacity>
                      {suggestionTypes.map((type) => {
                        const count = suggestions.filter((place) => place.type === type).length;
                        const isSelected = selectedSuggestionType === type;
                        return (
                          <TouchableOpacity
                            key={type}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected }}
                            style={[
                              styles.quickFilterChip,
                              isSelected && styles.quickFilterChipActive,
                            ]}
                            onPress={() => selectSuggestionType(type)}
                          >
                            <Text style={[
                              styles.quickFilterText,
                              isSelected && styles.quickFilterTextActive,
                            ]}>
                              {type} · {count}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
                {!voteData?.finalizedPlace && (
                  <Text style={styles.voteHint}>
                    Bạn có thể đổi hoặc bỏ phiếu cho đến khi trưởng nhóm chốt điểm hẹn.
                  </Text>
                )}
              </>
            )}
          </View>
        )}
        renderItem={({ item, index }) => {
          const voteEntry = voteData?.tally?.find((t) => t.placeId === String(item.id));
          const voteCount = voteEntry?.count || 0;
          const voterNames = voteEntry?.voterNames || [];
          const isMyVote = Boolean(myUserId && voteEntry?.voterIds?.includes(String(myUserId)));
          const isFinalized = !!voteData?.finalizedPlace;
          const isWinner = voteData?.finalizedPlace?.placeId === String(item.id);
          const visibleVoterNames = voterNames.slice(0, 3).join(', ');
          const additionalVoterCount = voterNames.length - 3;

          return (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: String(item.id) === selectedPlaceId }}
              activeOpacity={0.8}
              onPress={() => selectPlace(item)}
              style={[
                styles.placeRow,
                shadow,
                String(item.id) === selectedPlaceId && styles.selectedPlaceRow,
                isWinner && styles.winnerPlaceRow,
              ]}
            >
              <View style={styles.rankBadge}>
                <Text style={styles.rankText}>{index + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.placeName} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.placeType}>{item.type}</Text>
                {Array.isArray(item.travelTimes) && (
                  <View style={styles.travelTimeList}>
                    {item.travelTimes.map((travelTime) => (
                      <Text
                        key={travelTime.userId}
                        style={styles.travelTimeText}
                        numberOfLines={1}
                      >
                        {travelTime.name}: {Number.isFinite(travelTime.durationSeconds)
                          ? formatTravelDuration(travelTime.durationSeconds)
                          : 'Không tìm thấy tuyến'}
                        {' · '}{getTravelModeLabel(travelTime.travelMode)}
                      </Text>
                    ))}
                  </View>
                )}
                {isWinner && (
                  <View style={styles.winnerBadge}>
                    <Ionicons name="checkmark-circle" size={13} color={colors.success} />
                    <Text style={styles.winnerBadgeText}>Điểm hẹn đã chốt</Text>
                  </View>
                )}
                <TouchableOpacity
                  style={styles.mapsLink}
                  onPress={() => handleViewOnGoogleMaps(item)}
                >
                  <Ionicons name="image-outline" size={14} color={colors.primary} />
                  <Text style={styles.mapsLinkText}>Xem ảnh & review</Text>
                </TouchableOpacity>
                {voteCount > 0 && (
                  <View>
                    <Text style={styles.voteCountText}>
                      <Ionicons name="people" size={12} color={colors.accent} /> {voteCount} lượt bình chọn
                    </Text>
                    {voterNames.length > 0 && (
                      <Text style={styles.voterNamesText} numberOfLines={2}>
                        Đã chọn: {visibleVoterNames}
                        {additionalVoterCount > 0 ? ` và ${additionalVoterCount} người khác` : ''}
                      </Text>
                    )}
                  </View>
                )}
              </View>
              <View style={{ alignItems: 'center', gap: 6 }}>
                <View style={styles.distancePill}>
                  <Text style={styles.distanceText}>{item.distance.toFixed(2)} km</Text>
                </View>
                <TouchableOpacity
                  style={styles.voteButton}
                  onPress={() => handleVote(item)}
                  disabled={isFinalized || voting}
                >
                  <Ionicons
                    name={isMyVote ? 'checkmark-circle' : 'checkmark-circle-outline'}
                    size={24}
                    color={isMyVote ? colors.success : colors.textSecondary}
                  />
                  <Text style={styles.voteButtonLabel}>
                    {isMyVote ? 'Bỏ bình chọn' : 'Bình chọn'}
                  </Text>
                </TouchableOpacity>
                {voteData?.canFinalize && !isFinalized && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={styles.finalizeButton}
                    onPress={() => handleFinalizePlace(item)}
                    disabled={Boolean(finalizingPlaceId)}
                  >
                    {finalizingPlaceId === String(item.id) ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Text style={styles.finalizeButtonLabel}>Chốt quán</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={(
          data && !loading ? (
            <View style={styles.emptyBlock}>
              <Ionicons name="search-outline" size={30} color={colors.textSecondary} />
              <Text style={styles.emptyTitle}>
                {selectedSuggestionType === 'all'
                  ? 'Chưa tìm thấy địa điểm phù hợp'
                  : `Không có ${selectedSuggestionType.toLowerCase()} phù hợp`}
              </Text>
              <Text style={styles.emptyText}>
                {selectedSuggestionType === 'all'
                  ? `Chưa có địa điểm có tên và địa chỉ trong bán kính ${(data?.searchRadiusMeters || 1500) / 1000} km. Thử chọn thêm loại địa điểm hoặc làm mới.`
                  : 'Thử chọn loại khác hoặc chuyển về Tất cả để xem các địa điểm khác.'}
              </Text>
            </View>
          ) : null
        )}
        ListFooterComponent={(
          <View>
            {filteredSuggestions.length > COLLAPSED_SUGGESTION_COUNT && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: suggestionsExpanded }}
                style={styles.suggestionsToggle}
                onPress={() => setSuggestionsExpanded((expanded) => !expanded)}
                activeOpacity={0.8}
              >
                <Text style={styles.suggestionsToggleText}>
                  {suggestionsExpanded
                    ? 'Thu gọn'
                    : `Xem tất cả (${filteredSuggestions.length})`}
                </Text>
                <Ionicons
                  name={suggestionsExpanded ? 'chevron-up' : 'chevron-down'}
                  size={17}
                  color={colors.primary}
                />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.refreshButton, (loading || refreshing) && styles.refreshButtonDisabled]}
              onPress={fetchSuggestions}
              disabled={loading || refreshing}
              activeOpacity={0.85}
            >
              <Ionicons name="refresh" size={16} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={styles.refreshText}>
                {loading || refreshing ? 'Đang cập nhật...' : 'Làm mới gợi ý'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  suggestionsList: {
    flex: 1,
  },
  suggestionsListContent: {
    paddingBottom: spacing.lg,
  },
  title: {
    ...typography.title,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  mapCard: {
    marginTop: spacing.xs,
    borderRadius: radius.md,
    overflow: 'hidden',
    height: 420,
  },
  stickyMapCard: {
    flexShrink: 0,
  },
  routeSummary: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: spacing.sm,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  routeSummaryError: {
    borderColor: '#F0C7C3',
    borderWidth: 1,
  },
  routeSummaryCopy: {
    flex: 1,
  },
  routeSummaryText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  routeSummaryNote: {
    color: colors.textSecondary,
    fontSize: 9,
    marginTop: 2,
  },
  routeSummaryErrorText: {
    color: colors.danger,
    fontSize: 11,
    fontWeight: '700',
  },
  map: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceMuted,
  },
  centroidCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
    alignItems: 'center',
    gap: spacing.md,
  },
  centroidIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: '#FCE9E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centroidCopy: { flex: 1 },
  suggestionsHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  voteHint: {
    ...typography.subtitle,
    fontSize: 12,
    marginBottom: spacing.sm,
  },
  searchRadiusHint: {
    ...typography.subtitle,
    fontSize: 11,
    marginBottom: spacing.xs,
  },
  quickFilterSection: { marginTop: spacing.xs, marginBottom: spacing.sm },
  quickFilterLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', marginBottom: spacing.xs },
  quickFilterOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  quickFilterChip: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  quickFilterChipActive: { backgroundColor: colors.primary },
  quickFilterText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
  quickFilterTextActive: { color: '#fff' },
  suggestionsTitle: { ...typography.body, fontSize: 17, fontWeight: '800' },
  suggestionsCount: {
    color: colors.primary,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    fontWeight: '800',
  },
  centroidLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  centroidValue: {
    ...typography.body,
    fontWeight: '700',
    marginTop: 3,
  },
  centroidComparison: {
    color: colors.textSecondary,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  selectedPlaceRow: {
    borderWidth: 2,
    borderColor: colors.accent,
  },
  winnerPlaceRow: {
    borderWidth: 2,
    borderColor: colors.success,
    backgroundColor: '#F3F7EF',
  },
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontWeight: '700',
    color: colors.accent,
    fontSize: 13,
  },
  placeName: {
    ...typography.body,
    fontWeight: '600',
  },
  placeType: {
    fontSize: 12,
    color: colors.accent,
    fontWeight: '600',
    marginTop: 2,
  },
  travelTimeList: {
    marginTop: 6,
    gap: 2,
  },
  travelTimeText: {
    color: colors.textPrimary,
    fontSize: 10,
    lineHeight: 15,
  },
  mapsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  mapsLinkText: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  voteCountText: {
    fontSize: 12,
    color: colors.accent,
    marginTop: 4,
  },
  voterNamesText: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  voteButton: {
    marginTop: 2,
    alignItems: 'center',
  },
  voteButtonLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  finalizeButton: {
    minWidth: 64,
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  finalizeButtonLabel: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  distancePill: {
    backgroundColor: '#E9F0E5',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  distanceText: {
    color: colors.success,
    fontWeight: '700',
    fontSize: 12,
  },
  finalizedCard: {
    backgroundColor: '#E9F3EC',
    borderWidth: 1.5,
    borderColor: colors.success,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  finalizedCardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  finalizedIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finalizedCardTitle: {
    flex: 1,
  },
  finalizedEyebrow: {
    color: colors.success,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  finalizedName: {
    ...typography.body,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  finalizedCheck: {
    alignSelf: 'flex-start',
  },
  finalizedAddress: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: spacing.sm,
  },
  finalizedMapButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.success,
    borderRadius: radius.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
  },
  finalizedMapButtonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 12,
    flex: 1,
    textAlign: 'center',
  },
  winnerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: '#E9F3EC',
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 5,
  },
  winnerBadgeText: {
    color: colors.success,
    fontSize: 10,
    fontWeight: '800',
  },
  categoryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  categoryHeadingCopy: {
    flex: 1,
  },
  categoryHeaderAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  categoryTitle: {
    ...typography.body,
    fontWeight: '800',
  },
  categorySummary: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
    marginTop: 3,
  },
  categoryEditLabel: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  categoryDescription: {
    ...typography.subtitle,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  categoryOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  categoryChip: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  categoryChipSelected: {
    backgroundColor: '#E7EFEB',
    borderColor: colors.primary,
  },
  categoryChipDisabled: {
    opacity: 0.78,
  },
  categoryChipText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  categoryChipTextSelected: {
    color: colors.primary,
    fontWeight: '800',
  },
  categorySaveButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    marginTop: spacing.md,
  },
  categorySaveButtonDisabled: {
    opacity: 0.7,
  },
  categorySaveButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: '#F8E4E1',
  },
  warningText: { flex: 1, color: colors.danger, fontSize: 12, lineHeight: 17 },
  errorBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  errorTitle: { ...typography.body, fontWeight: '700', marginTop: spacing.md },
  errorText: { ...typography.subtitle, textAlign: 'center', lineHeight: 20, marginTop: spacing.xs },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  retryText: { ...typography.button, color: colors.primary },
  emptyBlock: {
    alignItems: 'center',
    marginTop: spacing.xl,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  emptyText: {
    ...typography.subtitle,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyTitle: {
    ...typography.body,
    fontWeight: '700',
  },
  suggestionsToggle: {
    minHeight: 42,
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  suggestionsToggleText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  refreshButton: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    paddingVertical: 14,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshText: {
    color: colors.primary,
    fontWeight: '700',
  },
  refreshButtonDisabled: { opacity: 0.55 },
});