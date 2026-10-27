import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getMeetupHistory } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing, typography, shadow } from '../theme/theme';

function formatCompletedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Thời gian không xác định';
  return date.toLocaleString('vi-VN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MeetupHistoryScreen() {
  const { token } = useAuth();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const loadHistory = useCallback(async () => {
    try {
      const result = await getMeetupHistory(token);
      setHistory(result.history);
      setError(null);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Không thể tải lịch sử cuộc hẹn.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => {
    loadHistory();
  }, [loadHistory]));

  const refresh = () => {
    setRefreshing(true);
    loadHistory();
  };

  const openPlace = async (place) => {
    const query = Number.isFinite(place.lat) && Number.isFinite(place.lng)
      ? `${place.lat},${place.lng}`
      : `${place.name} ${place.address || ''}`.trim();
    try {
      await Linking.openURL(
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
      );
    } catch (openError) {
      Alert.alert('Không mở được bản đồ', openError.message || 'Vui lòng thử lại.');
    }
  };

  if (loading) {
    return <ActivityIndicator style={styles.loader} size="large" color={colors.primary} />;
  }

  return (
    <FlatList
      data={history}
      keyExtractor={(item) => item.historyId}
      contentContainerStyle={[
        styles.listContent,
        history.length === 0 && styles.emptyListContent,
      ]}
      refreshControl={(
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      )}
      ListHeaderComponent={<Text style={styles.intro}>Những điểm hẹn nhóm đã cùng chốt.</Text>}
      renderItem={({ item }) => (
        <View style={[styles.card, shadow]}>
          <View style={styles.cardHeader}>
            <View style={styles.groupIcon}>
              <Ionicons name="people" size={18} color={colors.primary} />
            </View>
            <View style={styles.cardHeaderCopy}>
              <Text style={styles.groupName} numberOfLines={1}>{item.groupName}</Text>
              <Text style={styles.date}>Đã chốt {formatCompletedAt(item.finalizedAt)}</Text>
            </View>
            <Ionicons name="checkmark-circle" size={20} color={colors.success} />
          </View>

          <View style={styles.placeBlock}>
            <Ionicons name="location" size={18} color={colors.accent} />
            <View style={styles.placeCopy}>
              <Text style={styles.placeName}>{item.place.name}</Text>
              {item.place.address ? (
                <Text style={styles.address} numberOfLines={2}>{item.place.address}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.participantsBlock}>
            <Ionicons name="people-outline" size={15} color={colors.textSecondary} />
            <Text style={styles.participants} numberOfLines={2}>
              {item.participants.map((participant) => participant.name).join(', ')}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.mapButton}
            onPress={() => openPlace(item.place)}
            activeOpacity={0.85}
          >
            <Ionicons name="map-outline" size={17} color={colors.primary} />
            <Text style={styles.mapButtonText}>Mở địa điểm trên bản đồ</Text>
            <Ionicons name="arrow-forward" size={15} color={colors.primary} />
          </TouchableOpacity>
        </View>
      )}
      ListEmptyComponent={(
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Ionicons name={error ? 'cloud-offline-outline' : 'time-outline'} size={30} color={error ? colors.danger : colors.primary} />
          </View>
          <Text style={[styles.emptyTitle, error && styles.errorTitle]}>
            {error ? 'Không tải được lịch sử' : 'Chưa có cuộc hẹn nào'}
          </Text>
          <Text style={styles.emptyHint}>
            {error || 'Khi nhóm chốt một địa điểm, cuộc hẹn sẽ được lưu tại đây.'}
          </Text>
          {error && (
            <TouchableOpacity style={styles.retryButton} onPress={refresh}>
              <Ionicons name="refresh" size={16} color={colors.primary} />
              <Text style={styles.retryText}>Thử lại</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  loader: { flex: 1, backgroundColor: colors.background },
  listContent: { padding: spacing.md, paddingBottom: spacing.xl },
  emptyListContent: { flexGrow: 1 },
  intro: { ...typography.subtitle, marginBottom: spacing.md },
  card: {
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  groupIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  cardHeaderCopy: { flex: 1 },
  groupName: { ...typography.body, fontWeight: '800' },
  date: { ...typography.subtitle, fontSize: 11, marginTop: 2 },
  placeBlock: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  placeCopy: { flex: 1 },
  placeName: { ...typography.body, fontWeight: '700' },
  address: { ...typography.subtitle, fontSize: 12, lineHeight: 17, marginTop: 3 },
  participantsBlock: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, marginTop: spacing.md },
  participants: { ...typography.subtitle, flex: 1, fontSize: 12, lineHeight: 18 },
  mapButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
  },
  mapButtonText: { flex: 1, color: colors.primary, fontSize: 12, fontWeight: '700' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  emptyIcon: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  emptyTitle: { ...typography.body, fontWeight: '800', marginTop: spacing.md },
  errorTitle: { color: colors.danger },
  emptyHint: { ...typography.subtitle, textAlign: 'center', marginTop: spacing.xs, lineHeight: 20 },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  retryText: { color: colors.primary, fontWeight: '700' },
});
