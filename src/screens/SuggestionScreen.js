import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  AccessibilityInfo,
  Animated,
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  ScrollView,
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

function AnimatedVoterChip({ name, voterId, index, reduceMotion }) {
  const entrance = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      entrance.setValue(1);
      return undefined;
    }
    entrance.setValue(0);
    const animation = Animated.parallel([
      Animated.timing(entrance, {
        toValue: 1,
        duration: 170,
        delay: Math.min(index, 5) * 26,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [entrance, index, reduceMotion, voterId]);

  const initials = String(name || '?').trim().split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase();
  return (
    <Animated.View style={{ opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
      <View style={styles.voterChip}>
        <View style={styles.voterAvatar}>
          <Text style={styles.voterAvatarText}>{initials || '?'}</Text>
        </View>
        <Text style={styles.voterName} numberOfLines={1}>{name}</Text>
      </View>
    </Animated.View>
  );
}

function AnimatedVoteButton({ children, style, onPress, disabled, accessibilityLabel, feedbackToken, reduceMotion }) {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!feedbackToken || reduceMotion) {
      scale.setValue(1);
      return undefined;
    }
    const animation = Animated.sequence([
      Animated.timing(scale, { toValue: 0.94, duration: 80, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, stiffness: 420, damping: 22, mass: 0.6, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [feedbackToken, reduceMotion, scale]);

  const animatePress = (toValue) => {
    if (reduceMotion) return;
    Animated.spring(scale, { toValue, stiffness: 420, damping: 28, mass: 0.6, useNativeDriver: true }).start();
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={style}
        onPress={onPress}
        onPressIn={() => animatePress(0.97)}
        onPressOut={() => animatePress(1)}
        disabled={disabled}
        activeOpacity={1}
      >
        {children}
      </TouchableOpacity>
    </Animated.View>
  );
}

function getPlaceTypeIcon(type = '') {
  if (/cafe|coffee|cà phê/i.test(type)) return 'cafe-outline';
  if (/restaurant|food|nhà hàng|ăn|bánh|kem/i.test(type)) return 'restaurant-outline';
  if (/cinema|movie|phim/i.test(type)) return 'film-outline';
  return 'location-outline';
}

const PLACE_ICON_VARIANTS = {
  cafe: [
    ['cafe-outline', '☕'], ['ice-cream-outline', '🍦'], ['storefront-outline', '🧋'],
    ['leaf-outline', '🍵'], ['flower-outline', '🌸'], ['beer-outline', '🥤'],
    ['wine-outline', '🍷'], ['fast-food-outline', '🥪'], ['pizza-outline', '🍕'],
    ['nutrition-outline', '🥗'],
  ],
  food: [
    ['restaurant-outline', '🍽'], ['fast-food-outline', '🍔'], ['pizza-outline', '🍕'],
    ['nutrition-outline', '🥗'], ['fish-outline', '🐟'], ['flame-outline', '🔥'],
    ['basket-outline', '🧺'], ['beer-outline', '🍻'], ['wine-outline', '🍷'],
    ['ice-cream-outline', '🍨'],
  ],
  movie: [
    ['film-outline', '🎬'], ['ticket-outline', '🎟'], ['videocam-outline', '📽'],
    ['tv-outline', '📺'], ['sparkles-outline', '✨'],
  ],
  other: [
    ['location-outline', '📍'], ['compass-outline', '🧭'], ['map-outline', '🗺'],
    ['business-outline', '🏛'], ['navigate-outline', '🧭'], ['earth-outline', '🌐'],
  ],
};

function getPlaceFamily(type = '') {
  if (/cafe|coffee|cà phê/i.test(type)) return 'cafe';
  if (/cinema|movie|phim/i.test(type)) return 'movie';
  if (/restaurant|food|nhà hàng|ăn|bánh|kem/i.test(type)) return 'food';
  return 'other';
}

function createPlaceIconAssignments(places) {
  const usedIcons = new Set();
  const usedSymbols = new Set();
  const fallbackVariants = Object.values(PLACE_ICON_VARIANTS).flat();
  const assignments = {};
  places.forEach((place) => {
    const family = getPlaceFamily(place.type);
    const candidates = [...PLACE_ICON_VARIANTS[family], ...fallbackVariants];
    const variant = candidates.find(([icon, symbol]) => !usedIcons.has(icon) && !usedSymbols.has(symbol));
    if (!variant) return;
    usedIcons.add(variant[0]);
    usedSymbols.add(variant[1]);
    assignments[String(place.id)] = { icon: variant[0], symbol: variant[1] };
  });
  return assignments;
}

function PlaceThumbnail({ imageUrl, type, iconName }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={styles.placeThumbnail}>
      {imageUrl && !failed ? (
        <>
          <Image source={{ uri: imageUrl }} style={styles.placeThumbnailImage} onError={() => setFailed(true)} />
          <View style={styles.placePhotoGlyph}>
            <Ionicons name={iconName || getPlaceTypeIcon(type)} size={11} color={colors.primary} />
          </View>
        </>
      ) : (
        <Ionicons name={iconName || getPlaceTypeIcon(type)} size={20} color={colors.primary} />
      )}
    </View>
  );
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
      type: place.type || '',
      markerSymbol: data.iconAssignments?.[String(place.id)]?.symbol || String(index + 1),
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
        min-width: 28px; height: 28px; padding: 0 3px; border: 2px solid white; border-radius: 50%;
        background: #E76F51; color: white; display: flex; align-items: center;
        justify-content: center; font: 700 12px sans-serif; box-shadow: 0 2px 5px #0005;
        transition: background-color 180ms ease, transform 180ms ease;
        animation: place-pin-enter 250ms cubic-bezier(.2, .8, .2, 1) both;
        animation-delay: var(--pin-delay, 0ms);
      }
      @keyframes place-pin-enter { 0% { transform: scale(.55); opacity: .4; } 70% { transform: scale(1.16); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
      .place-pin.selected {
        background: #146356; transform: scale(1.2);
        animation: place-pin-pop 220ms cubic-bezier(.2, .8, .2, 1) both;
        animation-delay: 0ms;
      }
      @keyframes place-pin-pop {
        0% { transform: scale(.82); }
        72% { transform: scale(1.28); }
        100% { transform: scale(1.2); }
      }
      @media (prefers-reduced-motion: reduce) {
        .place-pin, .place-pin.selected { transition: none; animation: none; }
      }
      .place-cluster {
        display: flex; align-items: center; justify-content: center; width: 42px; height: 42px;
        border: 3px solid rgba(190, 106, 67, .28); border-radius: 50%;
        background: #E76F51; color: #fff; font: 700 13px sans-serif;
        box-shadow: 0 2px 7px #0004;
      }
      .center-pin {
        width: 18px; height: 18px; border: 3px solid white; border-radius: 50%;
        background: #3978c5; box-shadow: 0 1px 5px #0007;
      }
      #map-error {
        display: none; position: absolute; z-index: 1000; bottom: 8px; left: 8px; right: 8px;
        padding: 8px 12px; border: 1px solid #e8ded2; border-radius: 10px;
        background: rgba(255, 255, 255, .96); color: #18312C;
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
          html: '<div class="place-pin' + (selected ? ' selected' : '') + '" style="--pin-delay:' + Math.min(place.rank * 28, 280) + 'ms">' + place.markerSymbol + '</div>',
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
        setTimeout(() => sendRouteStatus({ type: 'map-ready' }), 0);
      } else {
        document.getElementById('map-error').style.display = 'block';
      }
    </script>
  </body>
</html>`;
}

export default function SuggestionScreen({ route, navigation }) {
  const { groupId } = route.params;
  const { token, user, socket } = useAuth();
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
  const [voteData, setVoteData] = useState(null);
  const [draftPlaceCategories, setDraftPlaceCategories] = useState(null);
  const [placeCategoriesLocked, setPlaceCategoriesLocked] = useState(false);
  const [categoriesExpanded, setCategoriesExpanded] = useState(true);
  const [savingCategories, setSavingCategories] = useState(false);
  const [voting, setVoting] = useState(false);
  const [finalizingPlaceId, setFinalizingPlaceId] = useState(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [voteFeedback, setVoteFeedback] = useState(null);
  const [centroidAddress, setCentroidAddress] = useState(null);
  const selectedRouteRef = useRef(null);
  const mapRef = useRef(null);
  const mapReadyRef = useRef(false);
  const routeRequestRef = useRef(0);
  const voteFeedbackTokenRef = useRef(0);
  const suggestions = data?.suggestions || EMPTY_SUGGESTIONS;
  const placeIconAssignments = useMemo(
    () => createPlaceIconAssignments(suggestions),
    [suggestions]
  );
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
  const currentSearchRadius = data?.searchRadiusMeters || 1500;
  const nextSearchRadius = currentSearchRadius < 3000
    ? 3000
    : currentSearchRadius < 5000 ? 5000 : null;
  const mapHtml = useMemo(
    () => (data ? createMapHtml({ ...data, suggestions: filteredSuggestions, iconAssignments: placeIconAssignments }) : ''),
    [data, filteredSuggestions, placeIconAssignments]
  );
  const mapSource = useMemo(() => ({
    html: mapHtml,
    baseUrl: 'https://www.openstreetmap.org/',
  }), [mapHtml]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const fetchSuggestions = useCallback(async (radiusMeters) => {
    if (dataRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    mapReadyRef.current = false;
    try {
      const result = await getSuggestions(token, groupId, radiusMeters);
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
      const interval = setInterval(fetchVoteResults, 30000);
      return () => clearInterval(interval);
    }, [fetchVoteResults])
  );

  useEffect(() => {
    if (!socket) return undefined;
    const onGroupUpdated = (update) => {
      if (String(update?.groupId) !== String(groupId)) return;
      if (update.reason === 'vote' || update.reason === 'finalized') fetchVoteResults();
      if (['location', 'categories', 'member_joined', 'member_left'].includes(update.reason)) {
        fetchSuggestions();
        fetchVoteResults();
      }
    };
    socket.on('group:updated', onGroupUpdated);
    return () => socket.off('group:updated', onGroupUpdated);
  }, [socket, groupId, fetchSuggestions, fetchVoteResults]);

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
    if (mapReadyRef.current) {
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
      if (mapReadyRef.current) {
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
      if (message.type === 'map-ready') {
        mapReadyRef.current = true;
        if (selectedPlaceId) {
          mapRef.current?.injectJavaScript(
            `window.selectPlace && window.selectPlace(${serializeForHtml(selectedPlaceId)}, false); true;`
          );
        }
        if (selectedRouteRef.current) {
          const { placeId, coordinates } = selectedRouteRef.current;
          mapRef.current?.injectJavaScript(
            `window.showRoute && window.showRoute(${serializeForHtml(placeId)}, ${coordinates}); true;`
          );
        }
        return;
      }
      if (message.type === 'map-init-error') {
        mapReadyRef.current = false;
        if (selectedPlaceId) {
          setRouteRendered(false);
          setRouteError(message.reason || 'Bản đồ chưa sẵn sàng để vẽ tuyến.');
        }
        return;
      }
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
      voteFeedbackTokenRef.current += 1;
      setVoteFeedback({ placeId: String(place.id), token: voteFeedbackTokenRef.current });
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
        <View style={[styles.mapCard, shadow]}>
          <WebView
            ref={mapRef}
            style={styles.map}
            originWhitelist={['*']}
            source={mapSource}
            javaScriptEnabled
            domStorageEnabled
            nestedScrollEnabled
            onLoadStart={() => {
              mapReadyRef.current = false;
              setRouteRendered(false);
            }}
            onLoadEnd={() => {
              mapRef.current?.injectJavaScript(`
                (function notifyMapReady(attempt) {
                  if (typeof window.showRoute === 'function' && window.ReactNativeWebView) {
                    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'map-ready' }));
                    return;
                  }
                  if (attempt < 20) {
                    setTimeout(function () { notifyMapReady(attempt + 1); }, 100);
                    return;
                  }
                  if (window.ReactNativeWebView) {
                    window.ReactNativeWebView.postMessage(JSON.stringify({
                      type: 'map-init-error',
                      reason: 'Bản đồ chưa tải xong chức năng vẽ tuyến. Hãy thử tải lại gợi ý.',
                    }));
                  }
                })(0);
                true;
              `);
            }}
            onMessage={handleMapMessage}
            onError={() => Alert.alert('Lỗi bản đồ', 'Không tải được bản đồ. Kiểm tra kết nối Internet và thử lại.')}
          />
        </View>
      )}

      {data && selectedPlaceId && (routeLoading || routeError || selectedRouteSummary) && (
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
                  {routeRendered ? 'Tuyến đường đang hiển thị trên bản đồ' : 'Đang tải tuyến lên bản đồ...'}
                </Text>
              </>
            ) : null}
          </View>
        </View>
      )}

      <FlatList
        data={visibleSuggestions}
        extraData={[voteData, selectedPlaceId, voting, finalizingPlaceId, voteFeedback, reduceMotion]}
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
                <View style={[styles.emptyIllustration, suggestionsError.includes('Chưa đủ vị trí') && styles.emptyIllustrationWarm]}>
                  <Ionicons
                    name={suggestionsError.includes('Chưa đủ vị trí') ? 'people-outline' : 'cloud-offline-outline'}
                    size={27}
                    color={suggestionsError.includes('Chưa đủ vị trí') ? colors.accent : colors.danger}
                  />
                </View>
                <Text style={styles.errorTitle}>
                  {suggestionsError.includes('Chưa đủ vị trí') ? 'Cần thêm vị trí thành viên' : 'Chưa tải được gợi ý'}
                </Text>
                <Text style={styles.errorText}>{suggestionsError}</Text>
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={() => (suggestionsError.includes('Chưa đủ vị trí') ? navigation.goBack() : fetchSuggestions())}
                  activeOpacity={0.85}
                >
                  <Ionicons
                    name={suggestionsError.includes('Chưa đủ vị trí') ? 'arrow-back' : 'refresh'}
                    size={16}
                    color={colors.primary}
                  />
                  <Text style={styles.retryText}>
                    {suggestionsError.includes('Chưa đủ vị trí') ? 'Về nhóm để nhắc mọi người' : 'Thử lại'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {data && (
              <>
                <View style={styles.centroidCard}>
                  <View style={styles.centroidIcon}>
                    <Ionicons name="locate" size={19} color={colors.accent} />
                  </View>
                  <View style={styles.centroidCopy}>
                    <Text style={styles.centroidLabel}>ĐIỂM TRUNG TÂM</Text>
                    <Text style={styles.centroidValue} numberOfLines={2}>
                      {centroidAddress || `${data.centroid.lat.toFixed(5)}, ${data.centroid.lng.toFixed(5)}`}
                    </Text>
                  </View>
                </View>

                <View style={styles.suggestionsHeading}>
                  <Text style={styles.suggestionsTitle}>Điểm hẹn gợi ý</Text>
                  <Text style={styles.suggestionsCount}>{filteredSuggestions.length}</Text>
                </View>
                <Text style={styles.searchRadiusHint}>
                  Trong {(data.searchRadiusMeters || 1500) / 1000} km · chạm địa điểm để xem đường đi.
                </Text>
                {suggestionTypes.length > 0 && (
                  <View style={styles.quickFilterSection}>
                    <ScrollView
                      horizontal
                      nestedScrollEnabled
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.quickFilterOptions}
                    >
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityState={{ selected: selectedSuggestionType === 'all' }}
                        style={[
                          styles.quickFilterChip,
                          selectedSuggestionType === 'all' && styles.quickFilterChipActive,
                        ]}
                        onPress={() => selectSuggestionType('all')}
                      >
                        <Ionicons name="apps-outline" size={14} color={selectedSuggestionType === 'all' ? '#fff' : colors.textSecondary} />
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
                            <Ionicons name={getPlaceTypeIcon(type)} size={14} color={isSelected ? '#fff' : colors.textSecondary} />
                            <Text style={[
                              styles.quickFilterText,
                              isSelected && styles.quickFilterTextActive,
                            ]}>
                              {type} · {count}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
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

          return (
            <View
              style={[
                styles.placeRow,
                String(item.id) === selectedPlaceId && styles.selectedPlaceRow,
                isWinner && styles.winnerPlaceRow,
              ]}
            >
              <View style={styles.placeTopRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: String(item.id) === selectedPlaceId }}
                  accessibilityLabel={`Chọn ${item.name}, ${item.distance.toFixed(2)} km`}
                  activeOpacity={0.82}
                  onPress={() => selectPlace(item)}
                  style={styles.placeMain}
                >
                  <PlaceThumbnail
                    imageUrl={item.imageUrl}
                    type={item.type}
                    iconName={placeIconAssignments[String(item.id)]?.icon}
                  />
                  <View style={styles.placeCopy}>
                    <Text style={styles.placeName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.placeType} numberOfLines={1}>{item.type}</Text>
                  </View>
                </TouchableOpacity>
                <View style={styles.distancePill}>
                  <Text style={styles.distanceText}>{item.distance.toFixed(2)} km</Text>
                </View>
              </View>
              {String(item.id) === selectedPlaceId && (
                <View style={styles.selectedRouteBadge}>
                  <Ionicons name="navigate" size={12} color={colors.primary} />
                  <Text style={styles.selectedRouteBadgeText}>
                    {routeLoading ? 'Đang tìm tuyến' : routeError ? 'Đã chọn · tuyến lỗi' : 'Đang chọn · xem tuyến trên bản đồ'}
                  </Text>
                </View>
              )}
              {Array.isArray(item.travelTimes) && item.travelTimes.length > 0 && (
                <View style={styles.travelTimeList}>
                  {item.travelTimes.map((travelTime) => (
                    <View key={travelTime.userId} style={styles.travelTimeChip}>
                      <Ionicons name="person-outline" size={11} color={colors.primary} />
                      <Text style={styles.travelTimeText} numberOfLines={1}>
                        {travelTime.name}: {Number.isFinite(travelTime.durationSeconds)
                          ? formatTravelDuration(travelTime.durationSeconds)
                          : 'Không tìm thấy tuyến'}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              {isWinner && (
                <View style={styles.placeStatusRow}>
                  <View style={styles.winnerBadge}>
                    <Ionicons name="checkmark-circle" size={15} color={colors.success} />
                    <Text style={styles.winnerBadgeText}>Điểm hẹn đã chốt</Text>
                  </View>
                </View>
              )}
              <View style={styles.voterList}>
                <View style={styles.voterListHeading}>
                  <Ionicons name="people" size={16} color={colors.primary} />
                  <Text style={styles.voterListTitle}>Ai đã chọn quán này</Text>
                  <View style={styles.voterTotalBadge}>
                    <Text style={styles.voterTotalText}>{voteCount}</Text>
                  </View>
                </View>
                {voterNames.length > 0 ? (
                  <View style={styles.voterChipList}>
                    {voterNames.map((name, voterIndex) => {
                      const voterId = voteEntry?.voterIds?.[voterIndex];
                      return (
                        <AnimatedVoterChip
                          key={voterId || `${name}-${voterIndex}`}
                          name={name}
                          voterId={voterId}
                          index={voterIndex}
                          reduceMotion={reduceMotion}
                        />
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.noVotersText}>Chưa có thành viên nào bình chọn</Text>
                )}
              </View>
              <View style={styles.placeFooter}>
                <TouchableOpacity style={styles.mapsLink} onPress={() => handleViewOnGoogleMaps(item)}>
                  <Ionicons name="open-outline" size={13} color={colors.primary} />
                  <Text style={styles.mapsLinkText}>Ảnh & review</Text>
                </TouchableOpacity>
                <View style={styles.placeActions}>
                <AnimatedVoteButton
                  accessibilityLabel={isMyVote ? `Bỏ bình chọn ${item.name}` : `Bình chọn ${item.name}`}
                  style={[styles.voteButton, isMyVote && styles.voteButtonSelected]}
                  onPress={() => handleVote(item)}
                  disabled={isFinalized || voting}
                  feedbackToken={voteFeedback?.placeId === String(item.id) ? voteFeedback.token : 0}
                  reduceMotion={reduceMotion}
                >
                  <Ionicons name={isMyVote ? 'checkmark-circle' : 'checkmark-circle-outline'} size={18} color="#fff" />
                  <Text style={styles.voteButtonLabel}>{isMyVote ? 'Đã chọn' : 'Bình chọn'}</Text>
                </AnimatedVoteButton>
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
              </View>
            </View>
          );
        }}
        ListEmptyComponent={(
          data && !loading ? (
            <View style={styles.emptyBlock}>
              <View style={styles.emptyIllustration}>
                <Ionicons name="search-outline" size={26} color={colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>
                {selectedSuggestionType === 'all'
                  ? 'Chưa tìm thấy địa điểm phù hợp'
                  : `Không có ${selectedSuggestionType.toLowerCase()} phù hợp`}
              </Text>
              <Text style={styles.emptyText}>
                {selectedSuggestionType === 'all'
                  ? nextSearchRadius
                    ? `Chưa tìm thấy địa điểm phù hợp trong bán kính ${(currentSearchRadius / 1000).toLocaleString('vi-VN')} km. Bạn có thể giữ loại địa điểm đã chọn và tìm rộng hơn.`
                    : `Chưa tìm thấy địa điểm phù hợp trong bán kính ${(currentSearchRadius / 1000).toLocaleString('vi-VN')} km. Thử chọn thêm loại địa điểm hoặc kiểm tra lại vị trí nhóm.`
                  : 'Thử chọn loại khác hoặc chuyển về Tất cả để xem các địa điểm khác.'}
              </Text>
              {selectedSuggestionType === 'all' && nextSearchRadius && (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.expandSearchAction}
                  onPress={() => fetchSuggestions(nextSearchRadius)}
                  disabled={loading || refreshing}
                  activeOpacity={0.86}
                >
                  <Ionicons name="expand-outline" size={16} color="#fff" />
                  <Text style={styles.expandSearchText}>Mở rộng tìm kiếm lên {nextSearchRadius / 1000} km</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.emptyAction}
                onPress={selectedSuggestionType === 'all' ? fetchSuggestions : () => selectSuggestionType('all')}
                activeOpacity={0.85}
              >
                <Ionicons
                  name={selectedSuggestionType === 'all' ? 'refresh' : 'apps-outline'}
                  size={15}
                  color={colors.primary}
                />
                <Text style={styles.emptyActionText}>
                  {selectedSuggestionType === 'all' ? 'Tìm lại địa điểm' : 'Xem tất cả loại địa điểm'}
                </Text>
              </TouchableOpacity>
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
    borderRadius: 20,
    overflow: 'hidden',
    height: 420,
    borderWidth: 1,
    borderColor: '#D9E4DF',
  },
  routeSummary: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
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
    borderRadius: 14,
    padding: spacing.sm,
    marginTop: spacing.sm,
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  centroidIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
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
  searchRadiusHint: {
    ...typography.subtitle,
    fontSize: 11,
    marginBottom: spacing.xs,
  },
  quickFilterSection: { marginTop: spacing.xs, marginBottom: spacing.xs },
  quickFilterOptions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingRight: spacing.md },
  quickFilterChip: {
    minHeight: 42,
    flexDirection: 'row',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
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
  placeRow: {
    flexDirection: 'column',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.sm,
    gap: spacing.xs,
    marginBottom: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  placeTopRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  placeMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  placeCopy: { flex: 1, minWidth: 0 },
  placeThumbnail: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  placeThumbnailImage: { width: '100%', height: '100%' },
  placePhotoGlyph: { position: 'absolute', right: 3, bottom: 3, width: 19, height: 19, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFE8' },
  placeActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  placeFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 2 },
  placeStatusRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  selectedPlaceRow: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: '#ECF5F1',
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
    color: colors.accentText,
    fontSize: 13,
  },
  placeName: {
    ...typography.body,
    fontWeight: '600',
  },
  placeType: {
    fontSize: 12,
    color: colors.accentText,
    fontWeight: '600',
    marginTop: 2,
  },
  selectedRouteBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 6,
  },
  selectedRouteBadgeText: { color: colors.primary, fontSize: 10, fontWeight: '800' },
  travelTimeList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 2,
    gap: 4,
  },
  travelTimeChip: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius.pill, backgroundColor: colors.primarySoft, paddingHorizontal: 6, paddingVertical: 3, maxWidth: '100%' },
  travelTimeText: {
    color: colors.primary,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: '700',
  },
  mapsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    justifyContent: 'center',
    marginTop: 1,
  },
  mapsLinkText: {
    fontSize: 9,
    color: colors.primary,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  voterList: { gap: 6, paddingTop: 7, paddingBottom: 2, borderTopWidth: 1, borderTopColor: colors.border },
  voterListHeading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  voterListTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: '800', flex: 1 },
  voterTotalBadge: { minWidth: 24, height: 24, borderRadius: radius.pill, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  voterTotalText: { color: colors.primary, fontSize: 12, fontWeight: '900' },
  voterChipList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  voterChip: { minHeight: 32, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4, paddingRight: 10, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  voterAvatar: { width: 24, height: 24, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  voterAvatarText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  voterName: { flexShrink: 1, color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  noVotersText: { color: colors.textSecondary, fontSize: 12, fontWeight: '500' },
  voteButton: {
    minHeight: 36,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  voteButtonSelected: { backgroundColor: colors.success },
  voteButtonLabel: {
    fontSize: 10,
    color: '#fff',
    fontWeight: '800',
    textAlign: 'center',
  },
  finalizeButton: {
    minWidth: 64,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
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
    backgroundColor: colors.primarySoft,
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
    backgroundColor: colors.primarySoft,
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
    backgroundColor: colors.primarySoft,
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
    paddingVertical: spacing.xl,
  },
  emptyIllustration: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  emptyIllustrationWarm: { backgroundColor: colors.accentSoft },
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
    paddingVertical: spacing.lg,
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptyText: {
    ...typography.subtitle,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyTitle: {
    ...typography.body,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
  emptyActionText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  expandSearchAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: radius.pill, backgroundColor: colors.primary, paddingHorizontal: spacing.md, marginTop: spacing.sm },
  expandSearchText: { color: '#fff', fontSize: 12, fontWeight: '800' },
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
