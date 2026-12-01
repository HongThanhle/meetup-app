import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  acceptFriendRequest,
  getNotifications,
  markAllNotificationsRead,
  removeFriendship,
  respondToRoomInvite,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing, typography, shadow } from '../theme/theme';

function notificationCopy(item) {
  switch (item.type) {
    case 'friend_request':
      if (item.resolution === 'accepted') return `Bạn đã chấp nhận lời mời kết bạn từ ${item.actorName}.`;
      if (item.resolution === 'declined') return `Bạn đã từ chối lời mời kết bạn từ ${item.actorName}.`;
      if (item.resolution === 'cancelled') return `${item.actorName} đã thu hồi lời mời kết bạn.`;
      return `${item.actorName} muốn kết bạn với bạn.`;
    case 'friend_accepted':
      return `${item.actorName} đã chấp nhận lời mời kết bạn.`;
    case 'room_invite':
      if (item.resolution === 'accepted') return `Bạn đã tham gia nhóm “${item.groupName || 'nhóm'}” theo lời mời của ${item.actorName}.`;
      if (item.resolution === 'declined') return `Bạn đã từ chối lời mời vào nhóm “${item.groupName || 'nhóm'}” của ${item.actorName}.`;
      if (item.resolution === 'cancelled') return `Lời mời vào nhóm “${item.groupName || 'nhóm'}” của ${item.actorName} đã bị hủy vì nhóm không còn tồn tại.`;
      if (item.resolution === 'expired') return `Lời mời vào nhóm “${item.groupName || 'nhóm'}” đã hết hạn.`;
      return `${item.actorName} mời bạn tham gia nhóm “${item.groupName || 'nhóm'}”.`;
    case 'room_invite_accepted':
      return `${item.actorName} đã tham gia nhóm “${item.groupName || 'nhóm'}”.`;
    case 'room_invite_expired':
      return `Lời mời vào nhóm “${item.groupName || 'nhóm'}” đã hết hạn.`;
    case 'room_invite_declined':
      return item.actorName === 'Hệ thống'
        ? `Lời mời vào nhóm “${item.groupName || 'nhóm'}” đã hết hạn.`
        : `${item.actorName} đã từ chối lời mời vào nhóm “${item.groupName || 'nhóm'}”.`;
    default:
      return 'Bạn có một thông báo mới.';
  }
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const elapsedMs = Date.now() - date.getTime();
  const elapsedMinutes = Math.floor(elapsedMs / 60000);
  if (elapsedMinutes < 1) return 'Vừa xong';
  if (elapsedMinutes < 60) return `${elapsedMinutes} phút trước`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours} giờ trước`;
  const elapsedDays = Math.floor(elapsedHours / 24);
  if (elapsedDays === 1) return 'Hôm qua';
  if (elapsedDays < 7) return `${elapsedDays} ngày trước`;
  return date.toLocaleDateString('vi-VN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function notificationIcon(type) {
  if (type.startsWith('friend')) return 'person-add-outline';
  if (type.startsWith('room_invite')) return 'people-outline';
  return 'notifications-outline';
}

function notificationAccent(type) {
  return type.startsWith('friend') ? styles.friendAvatar : styles.groupAvatar;
}

function historyGroups(items) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfWeek = new Date(today);
  const day = (today.getDay() + 6) % 7;
  startOfWeek.setDate(today.getDate() - day);
  const groups = [
    { title: 'Hôm nay', items: [] },
    { title: 'Tuần này', items: [] },
    { title: 'Trước đó', items: [] },
  ];
  items.forEach((item) => {
    const date = new Date(item.createdAt);
    if (date >= today) groups[0].items.push(item);
    else if (date >= startOfWeek) groups[1].items.push(item);
    else groups[2].items.push(item);
  });
  return groups.filter((group) => group.items.length > 0);
}

export default function NotificationsScreen({ navigation }) {
  const { token, socket } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [workingId, setWorkingId] = useState(null);
  const [markingRead, setMarkingRead] = useState(false);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);
  const paginationRef = useRef({ hasMore: false, loadingMore: false, nextCursor: null });

  const loadNotifications = useCallback(async ({ append = false } = {}) => {
    const pagination = paginationRef.current;
    if (append && (!pagination.hasMore || pagination.loadingMore || !pagination.nextCursor)) return;
    const requestId = requestSequence.current + 1;
    requestSequence.current = requestId;
    if (append) {
      paginationRef.current.loadingMore = true;
      setLoadingMore(true);
    } else {
      paginationRef.current.loadingMore = false;
      setLoading(true);
      setLoadingMore(false);
    }
    try {
      const result = await getNotifications(token, {
        cursor: append ? pagination.nextCursor : null,
        unreadOnly: filter === 'unread',
      });
      if (requestSequence.current !== requestId) return;
      setNotifications((current) => {
        if (!append) return result.notifications;
        const existingIds = new Set(current.map((item) => item.notificationId));
        return [...current, ...result.notifications.filter((item) => !existingIds.has(item.notificationId))];
      });
      setUnreadCount(result.unreadCount);
      paginationRef.current.hasMore = result.hasMore;
      paginationRef.current.nextCursor = result.nextCursor;
      paginationRef.current.loadingMore = false;
      setHasMore(result.hasMore);
      setNextCursor(result.nextCursor);
      setError('');
    } catch (err) {
      if (requestSequence.current === requestId) {
        setError(err.response?.data?.error || 'Không thể tải thông báo. Vui lòng thử lại.');
      }
    } finally {
      if (requestSequence.current === requestId) {
        paginationRef.current.loadingMore = false;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [filter, token]);

  useFocusEffect(
    useCallback(() => {
      loadNotifications();
    }, [loadNotifications])
  );

  React.useEffect(() => {
    if (!socket) return undefined;
    socket.on('notification:new', loadNotifications);
    socket.on('notification:updated', loadNotifications);
    return () => {
      socket.off('notification:new', loadNotifications);
      socket.off('notification:updated', loadNotifications);
    };
  }, [socket, loadNotifications]);

  const markRead = async () => {
    setMarkingRead(true);
    try {
      await markAllNotificationsRead(token);
      setNotifications((current) => current.map((item) => (
        item.readAt ? item : { ...item, readAt: new Date().toISOString() }
      )));
      setUnreadCount(0);
      if (filter === 'unread') {
        requestSequence.current += 1;
        paginationRef.current = { hasMore: false, loadingMore: false, nextCursor: null };
        setNotifications([]);
        setHasMore(false);
        setNextCursor(null);
      }
    } catch (err) {
      Alert.alert('Chưa cập nhật được', err.response?.data?.error || 'Vui lòng thử lại.');
    } finally {
      setMarkingRead(false);
    }
  };

  const respond = async (item, decision) => {
    setWorkingId(item.notificationId);
    try {
      if (item.type === 'friend_request') {
        if (decision === 'accepted') await acceptFriendRequest(token, item.friendshipId);
        else await removeFriendship(token, item.friendshipId);
      } else {
        const result = await respondToRoomInvite(token, { inviteId: item.inviteId, decision });
        if (decision === 'accepted') {
          navigation.navigate('GroupStatus', {
            groupId: result.group.groupId,
            groupName: result.group.groupName,
            inviteCode: result.group.inviteCode,
          });
        }
      }
      await loadNotifications();
    } catch (err) {
      Alert.alert(
        'Không thể phản hồi',
        err.response?.data?.error || 'Lời mời có thể đã hết hạn. Hãy tải lại danh sách.'
      );
      await loadNotifications();
    } finally {
      setWorkingId(null);
    }
  };

  const actionable = notifications.filter((item) => item.actionable);
  const history = historyGroups(notifications.filter((item) => !item.actionable));

  const renderCard = (item) => (
    <View key={item.notificationId} style={[styles.card, !item.readAt && styles.cardUnread, shadow]}>
      <View style={[styles.avatar, notificationAccent(item.type)]}>
        <Ionicons name={notificationIcon(item.type)} size={19} color={colors.primary} />
      </View>
      <View style={styles.cardContent}>
        <View style={styles.messageRow}>
          <Text style={styles.message}>{notificationCopy(item)}</Text>
          {!item.readAt && <View style={styles.unreadDot} />}
        </View>
        <Text style={styles.time}>{formatTime(item.createdAt)}</Text>
        {item.actionable && (
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.acceptButton}
              disabled={workingId === item.notificationId}
              onPress={() => respond(item, 'accepted')}
            >
              <Text style={styles.acceptText}>
                {workingId === item.notificationId ? 'Đang xử lý…' : 'Chấp nhận'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.declineButton}
              disabled={workingId === item.notificationId}
              onPress={() => respond(item, 'declined')}
            >
              <Text style={styles.declineText}>Từ chối</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.intro}>
        <Text style={styles.subtitle}>Lời mời và hoạt động của bạn bè.</Text>
        <View style={styles.toolbar}>
          <View style={styles.unreadSummary}>
            <View style={[styles.summaryDot, unreadCount === 0 && styles.summaryDotDone]} />
            <Text style={styles.unreadSummaryText}>
              {unreadCount > 0 ? `${unreadCount} chưa đọc` : 'Đã cập nhật'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.markReadButton, unreadCount === 0 && styles.markReadButtonDisabled]}
            disabled={unreadCount === 0 || markingRead}
            onPress={markRead}
            accessibilityRole="button"
            accessibilityLabel="Đánh dấu tất cả thông báo đã đọc"
          >
            {markingRead ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <>
                <Ionicons
                  name={unreadCount > 0 ? 'checkmark-done-outline' : 'checkmark-circle-outline'}
                  size={16}
                  color={unreadCount > 0 ? colors.primary : colors.textSecondary}
                />
                <Text style={[styles.markRead, unreadCount === 0 && styles.disabledText]}>
                  {unreadCount > 0 ? 'Đọc tất cả' : 'Đã đọc'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterButton, filter === 'all' && styles.filterButtonActive]}
            onPress={() => setFilter('all')}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === 'all' }}
          >
            <Text style={[styles.filterText, filter === 'all' && styles.filterTextActive]}>Tất cả</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterButton, filter === 'unread' && styles.filterButtonActive]}
            onPress={() => setFilter('unread')}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === 'unread' }}
          >
            <Text style={[styles.filterText, filter === 'unread' && styles.filterTextActive]}>
              Chưa đọc{unreadCount > 0 ? ` · ${unreadCount}` : ''}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loader} size="large" color={colors.primary} />
      ) : error ? (
        <View style={styles.emptyState}>
          <Ionicons name="cloud-offline-outline" size={40} color={colors.danger} />
          <Text style={styles.emptyText}>{error}</Text>
          <TouchableOpacity onPress={loadNotifications} style={styles.retryButton}>
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : notifications.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Ionicons name="notifications-outline" size={30} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>
            {filter === 'unread' ? 'Bạn đã xem hết thông báo' : 'Chưa có thông báo nào'}
          </Text>
          <Text style={styles.emptyText}>
            {filter === 'unread'
              ? 'Thông báo mới chưa đọc sẽ xuất hiện tại đây.'
              : 'Khi có lời mời kết bạn hoặc vào nhóm, thông báo sẽ xuất hiện tại đây.'}
          </Text>
        </View>
      ) : (
        <>
          {actionable.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Cần phản hồi</Text>
              {actionable.map(renderCard)}
            </View>
          )}
          {history.map((group) => (
            <View key={group.title} style={styles.section}>
              <Text style={styles.sectionTitle}>{group.title}</Text>
              {group.items.map(renderCard)}
            </View>
          ))}
          {hasMore && (
            <TouchableOpacity
              style={styles.loadMoreButton}
              onPress={() => loadNotifications({ append: true })}
              disabled={loadingMore}
              accessibilityRole="button"
              accessibilityLabel="Tải thêm thông báo"
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <>
                  <Text style={styles.loadMoreText}>Tải thêm thông báo</Text>
                  <Ionicons name="chevron-down" size={16} color={colors.primary} />
                </>
              )}
            </TouchableOpacity>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xl, flexGrow: 1, backgroundColor: colors.background },
  intro: { marginBottom: spacing.lg, paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  subtitle: { ...typography.subtitle, fontSize: 13 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginTop: spacing.md },
  unreadSummary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  summaryDot: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: colors.accent },
  summaryDotDone: { backgroundColor: colors.success },
  unreadSummaryText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  markReadButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  markReadButtonDisabled: { backgroundColor: colors.surfaceMuted, borderColor: colors.surfaceMuted },
  markRead: { color: colors.primary, fontSize: 11, fontWeight: '700' },
  filterRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  filterButton: { minHeight: 34, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  filterButtonActive: { backgroundColor: colors.primary },
  filterText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  filterTextActive: { color: '#fff' },
  disabledText: { color: colors.textSecondary },
  section: { marginBottom: spacing.lg },
  sectionTitle: { ...typography.body, fontSize: 14, fontWeight: '800', marginBottom: spacing.sm, paddingHorizontal: 2 },
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.sm },
  cardUnread: { backgroundColor: '#F8FBF9', borderColor: '#BFD9D0', borderLeftWidth: 3, borderLeftColor: colors.primary },
  avatar: { width: 42, height: 42, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  friendAvatar: { backgroundColor: '#FCE9E3' },
  groupAvatar: { backgroundColor: '#E8EEF8' },
  cardContent: { flex: 1 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  message: { flex: 1, ...typography.body, fontSize: 13, lineHeight: 20, fontWeight: '600' },
  unreadDot: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: colors.primary, marginTop: 5 },
  time: { ...typography.subtitle, fontSize: 11, marginTop: 5 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  acceptButton: { backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.sm },
  acceptText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  declineButton: { backgroundColor: colors.surfaceMuted, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.sm },
  declineText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  loader: { marginTop: spacing.xl },
  emptyState: { flex: 1, minHeight: 300, justifyContent: 'center', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
  emptyIcon: { width: 68, height: 68, borderRadius: radius.pill, backgroundColor: '#E7EFEB', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  emptyTitle: { ...typography.body, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  emptyText: { ...typography.subtitle, textAlign: 'center', lineHeight: 20, maxWidth: 280 },
  retryButton: { marginTop: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm },
  retryText: { color: colors.primary, fontWeight: '700' },
  loadMoreButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.xs, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  loadMoreText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
});
