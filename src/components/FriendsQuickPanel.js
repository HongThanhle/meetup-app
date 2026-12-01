import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getFriends } from '../services/api';
import { colors, radius, spacing, typography, shadow } from '../theme/theme';

export default function FriendsQuickPanel({ visible, onClose, onManageFriends, token, socket, user }) {
  const [friendsData, setFriendsData] = useState({
    friends: [],
    incomingRequests: [],
    pendingInvites: [],
  });
  const [friendsQuery, setFriendsQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadFriends = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getFriends(token);
      setFriendsData(result);
      setError(null);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Không thể tải danh sách bạn bè.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (visible) loadFriends();
  }, [visible, loadFriends]);

  useEffect(() => {
    if (!visible || !socket) return undefined;
    const refreshFriends = () => loadFriends();
    const updatePresence = (update) => {
      setFriendsData((current) => ({
        ...current,
        friends: current.friends.map((friend) => (
          friend.userId === update.userId
            ? { ...friend, status: update.status, lastSeenAt: update.lastSeenAt }
            : friend
        )),
      }));
    };
    const updatePresenceSnapshot = (snapshot) => {
      const onlineIds = new Set(snapshot.map((presence) => presence.userId));
      setFriendsData((current) => ({
        ...current,
        friends: current.friends.map((friend) => ({
          ...friend,
          status: onlineIds.has(friend.userId) ? 'online' : 'offline',
        })),
      }));
    };

    socket.on('friend:request', refreshFriends);
    socket.on('friend:accepted', refreshFriends);
    socket.on('friend:removed', refreshFriends);
    socket.on('room:invite', refreshFriends);
    socket.on('room:invite_updated', refreshFriends);
    socket.on('presence:update', updatePresence);
    socket.on('presence:snapshot', updatePresenceSnapshot);
    return () => {
      socket.off('friend:request', refreshFriends);
      socket.off('friend:accepted', refreshFriends);
      socket.off('friend:removed', refreshFriends);
      socket.off('room:invite', refreshFriends);
      socket.off('room:invite_updated', refreshFriends);
      socket.off('presence:update', updatePresence);
      socket.off('presence:snapshot', updatePresenceSnapshot);
    };
  }, [visible, socket, loadFriends]);

  const filteredFriends = useMemo(() => friendsData.friends.filter((friend) => (
    friend.name.toLowerCase().includes(friendsQuery.trim().toLowerCase())
  )), [friendsData.friends, friendsQuery]);
  const onlineFriends = filteredFriends.filter((friend) => friend.status === 'online');
  const offlineFriends = filteredFriends.filter((friend) => friend.status !== 'online');

  const openManagement = () => {
    onClose();
    onManageFriends();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.modal}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Đóng bảng bạn bè"
        />
        <View style={[styles.panel, shadow]}>
          <View style={styles.profileRow}>
            <View style={styles.profileIcon}>
              <Ionicons name="person" size={20} color="#fff" />
              <View style={styles.selfOnlineDot} />
            </View>
            <View style={styles.profileCopy}>
              <Text style={styles.profileName} numberOfLines={1}>{user?.name || 'Tài khoản'}</Text>
              <Text style={styles.profileStatus}>Bạn đang trực tuyến</Text>
            </View>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Đóng bảng bạn bè"
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.titleRow}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Đóng bảng bạn bè"
            activeOpacity={0.75}
          >
            <Text style={styles.title}>Bạn bè</Text>
            <Text style={styles.subtitle}>
              {onlineFriends.length} đang online · {friendsData.friends.length} bạn
            </Text>
          </TouchableOpacity>

          <View style={styles.search}>
            <Ionicons name="search" size={18} color={colors.textSecondary} />
            <TextInput
              style={styles.searchInput}
              value={friendsQuery}
              onChangeText={setFriendsQuery}
              placeholder="Tìm bạn bè"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {friendsQuery.length > 0 && (
              <TouchableOpacity onPress={() => setFriendsQuery('')} accessibilityLabel="Xóa tìm kiếm">
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          {loading ? (
            <ActivityIndicator style={styles.loading} color={colors.primary} />
          ) : error ? (
            <View style={styles.empty}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryButton} onPress={loadFriends}>
                <Text style={styles.retryText}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
            >
              {friendsData.incomingRequests.length > 0 && (
                <TouchableOpacity style={styles.pendingRequests} onPress={openManagement}>
                  <Ionicons name="person-add-outline" size={18} color={colors.accent} />
                  <Text style={styles.pendingRequestsText}>
                    {friendsData.incomingRequests.length} lời mời kết bạn đang chờ
                  </Text>
                  <Ionicons name="chevron-forward" size={17} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
              {onlineFriends.length > 0 && (
                <>
                  <Text style={styles.groupTitle}>ĐANG TRỰC TUYẾN — {onlineFriends.length}</Text>
                  {onlineFriends.map((friend) => (
                    <FriendRow key={friend.userId} friend={friend} online onPress={openManagement} />
                  ))}
                </>
              )}
              {offlineFriends.length > 0 && (
                <>
                  <Text style={styles.groupTitle}>NGOẠI TUYẾN — {offlineFriends.length}</Text>
                  {offlineFriends.map((friend) => (
                    <FriendRow key={friend.userId} friend={friend} onPress={openManagement} />
                  ))}
                </>
              )}
              {filteredFriends.length === 0 && (
                <View style={styles.empty}>
                  <Ionicons name="people-outline" size={30} color={colors.textSecondary} />
                  <Text style={styles.emptyText}>
                    {friendsData.friends.length === 0
                      ? 'Bạn chưa có bạn bè. Hãy gửi lời mời kết bạn để bắt đầu.'
                      : 'Không tìm thấy bạn bè phù hợp.'}
                  </Text>
                </View>
              )}
            </ScrollView>
          )}

          <TouchableOpacity style={styles.manageButton} onPress={openManagement} activeOpacity={0.85}>
            <Ionicons name="person-add-outline" size={18} color="#fff" />
            <Text style={styles.manageButtonText}>Quản lý bạn bè</Text>
            <Ionicons name="arrow-forward" size={17} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function FriendRow({ friend, online = false, onPress }) {
  return (
    <TouchableOpacity style={styles.friendRow} onPress={onPress} activeOpacity={0.75}>
      <View style={[styles.avatar, online && styles.avatarOnline]}>
        <Text style={styles.avatarText}>{friend.name.trim().charAt(0).toUpperCase()}</Text>
        <View style={[styles.statusDot, online && styles.statusOnline]} />
      </View>
      <View style={styles.friendCopy}>
        <Text style={styles.friendName} numberOfLines={1}>{friend.name}</Text>
        <Text style={[styles.friendStatus, online && styles.friendOnlineText]}>
          {online ? 'Đang trực tuyến' : 'Ngoại tuyến'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.textSecondary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  modal: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-end',
    padding: spacing.md,
    backgroundColor: 'rgba(12, 24, 21, 0.48)',
  },
  panel: {
    width: '100%',
    maxWidth: 390,
    height: '82%',
    padding: spacing.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  profileIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  selfOnlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.success,
  },
  profileCopy: { flex: 1 },
  profileName: { ...typography.body, fontWeight: '800' },
  profileStatus: { ...typography.subtitle, fontSize: 12, marginTop: 2 },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  titleRow: { marginTop: spacing.md, marginBottom: spacing.sm },
  title: { ...typography.body, fontSize: 18, fontWeight: '800' },
  subtitle: { ...typography.subtitle, fontSize: 12, marginTop: 2 },
  search: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  searchInput: { flex: 1, minHeight: 42, color: colors.textPrimary, fontSize: 14 },
  loading: { flex: 1 },
  list: { flex: 1, marginTop: spacing.sm },
  listContent: { paddingBottom: spacing.sm },
  pendingRequests: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: '#FCE9E3',
  },
  pendingRequestsText: { flex: 1, color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  groupTitle: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  friendRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  avatarOnline: { backgroundColor: '#DDF0E9' },
  avatarText: { color: colors.primary, fontSize: 15, fontWeight: '800' },
  statusDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 11,
    height: 11,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.textSecondary,
  },
  statusOnline: { backgroundColor: colors.success },
  friendCopy: { flex: 1 },
  friendName: { ...typography.body, fontWeight: '700' },
  friendStatus: { ...typography.subtitle, fontSize: 11, marginTop: 1 },
  friendOnlineText: { color: colors.success },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.sm },
  emptyText: { ...typography.subtitle, textAlign: 'center', fontSize: 13 },
  errorText: { ...typography.subtitle, color: colors.danger, textAlign: 'center' },
  retryButton: {
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  retryText: { color: colors.primary, fontWeight: '700', fontSize: 12 },
  manageButton: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
  },
  manageButtonText: { ...typography.button, color: '#fff', flex: 1 },
});
