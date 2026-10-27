import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import FriendsQuickPanel from '../components/FriendsQuickPanel';
import { getMyGroups, getUnreadNotificationCount } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, spacing, radius, typography, shadow } from '../theme/theme';

export default function MyGroupsScreen({ navigation }) {
  const { token, user, socket } = useAuth();
  const [groups, setGroups] = useState([]);
  const [friendsVisible, setFriendsVisible] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetchGroups = useCallback(async () => {
    try {
      const result = await getMyGroups(token);
      setGroups(result.groups);
      setError(null);
    } catch (err) {
      console.log('Lỗi lấy danh sách nhóm:', err.message);
      setError('Không thể tải danh sách nhóm. Kiểm tra kết nối rồi thử lại.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  const refreshGroups = useCallback(() => {
    setRefreshing(true);
    fetchGroups();
  }, [fetchGroups]);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const result = await getUnreadNotificationCount(token);
      setUnreadCount(result.unreadCount);
    } catch (err) {
      console.error('Không thể tải số thông báo chưa đọc:', err.message);
    }
  }, [token]);

  // Tự tải lại mỗi khi quay về màn hình này — ví dụ sau khi tạo nhóm mới hoặc rời nhóm
  useFocusEffect(
    useCallback(() => {
      fetchGroups();
    }, [fetchGroups])
  );

  useFocusEffect(
    useCallback(() => {
      refreshUnreadCount();
    }, [refreshUnreadCount])
  );

  React.useEffect(() => {
    if (!socket) return undefined;
    socket.on('notification:new', refreshUnreadCount);
    socket.on('notification:updated', refreshUnreadCount);
    return () => {
      socket.off('notification:new', refreshUnreadCount);
      socket.off('notification:updated', refreshUnreadCount);
    };
  }, [socket, refreshUnreadCount]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={styles.greetingPill}>
            <Ionicons name="sunny-outline" size={15} color={colors.accent} />
            <Text style={styles.greeting}>CHÀO {user?.name?.split(' ').pop() || 'BẠN'}</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.headerIconButton}
              onPress={() => navigation.navigate('Notifications')}
              accessibilityRole="button"
              accessibilityLabel={`Mở thông báo${unreadCount ? `, ${unreadCount} chưa đọc` : ''}`}
              activeOpacity={0.85}
            >
              <Ionicons name="notifications-outline" size={20} color={colors.primary} />
              {unreadCount > 0 && (
                <View style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerIconButton}
              onPress={() => navigation.navigate('Settings')}
              accessibilityRole="button"
              accessibilityLabel="Mở cài đặt"
              activeOpacity={0.85}
            >
              <Ionicons name="settings-outline" size={20} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Nhóm hẹn gặp</Text>
          {!loading && !error && (
            <View style={styles.groupCount}>
              <Ionicons name="people" size={14} color={colors.primary} />
              <Text style={styles.groupCountNumber}>{groups.length}</Text>
              <Text style={styles.groupCountLabel}>nhóm</Text>
            </View>
          )}
        </View>
        <Text style={styles.headerHint}>Lên kế hoạch gặp nhau, bắt đầu từ đây.</Text>
        <TouchableOpacity
          style={[styles.friendsQuickButton, friendsVisible && styles.friendsQuickButtonActive]}
          onPress={() => setFriendsVisible((visible) => !visible)}
          accessibilityRole="button"
          accessibilityLabel={friendsVisible ? 'Đóng bảng bạn bè' : 'Mở bảng bạn bè'}
          activeOpacity={0.85}
        >
          <Ionicons name="people-outline" size={18} color={colors.primary} />
          <Text style={[styles.friendsQuickButtonText, friendsVisible && styles.friendsQuickButtonTextActive]}>
            Bạn bè
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.sectionHeading}>
        <View>
          <Text style={styles.sectionTitle}>Không gian của bạn</Text>
          <Text style={styles.sectionSubtitle}>
            {groups.length > 0 ? 'Chọn một nhóm để tiếp tục lên lịch.' : 'Tạo nhóm mới hoặc tham gia bạn bè.'}
          </Text>
        </View>
        <Ionicons name="sparkles-outline" size={20} color={colors.accent} />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary} />
      ) : (
        <FlatList
          data={groups}
          keyExtractor={(item) => item.groupId}
          style={styles.groupList}
          contentContainerStyle={[
            styles.groupListContent,
            groups.length === 0 && styles.groupListEmpty,
          ]}
          refreshControl={(
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refreshGroups}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          )}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              style={[styles.groupCard, shadow]}
              activeOpacity={0.85}
              onPress={() =>
                navigation.navigate('GroupStatus', {
                  groupId: item.groupId,
                  groupName: item.groupName,
                  inviteCode: item.inviteCode,
                })
              }
            >
              <View style={[
                styles.groupIcon,
                index % 3 === 1 && styles.groupIconWarm,
                index % 3 === 2 && styles.groupIconBlue,
              ]}>
                <Ionicons name="people" size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.groupName} numberOfLines={1}>{item.groupName}</Text>
                <View style={styles.groupMetaRow}>
                  <Ionicons name="people-outline" size={13} color={colors.textSecondary} />
                  <Text style={styles.groupMeta}>{item.memberCount} thành viên</Text>
                </View>
              </View>
              <View style={styles.groupArrow}>
                <Ionicons name="arrow-forward" size={16} color={colors.primary} />
              </View>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            error ? (
              <View style={styles.emptyBlock}>
                <Ionicons name="cloud-offline-outline" size={38} color={colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
                <TouchableOpacity style={styles.retryButton} onPress={refreshGroups} activeOpacity={0.85}>
                  <Ionicons name="refresh" size={16} color={colors.primary} />
                  <Text style={styles.retryText}>Thử lại</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.emptyBlock}>
                <Ionicons name="clipboard-outline" size={40} color={colors.textSecondary} />
                <Text style={styles.emptyText}>Bạn chưa có nhóm nào.{'\n'}Tạo nhóm mới để bắt đầu hẹn gặp!</Text>
              </View>
            )
          }
        />
      )}

      <TouchableOpacity
        style={styles.primaryButton}
        onPress={() => navigation.navigate('GroupCreateJoin')}
        activeOpacity={0.85}
      >
        <View style={styles.primaryButtonIcon}>
          <Ionicons name="add" size={22} color={colors.primary} />
        </View>
        <View style={styles.primaryButtonCopy}>
          <Text style={styles.primaryButtonText}>Tạo nhóm / Tham gia</Text>
          <Text style={styles.primaryButtonHint}>Mời bạn bè cùng lên kế hoạch</Text>
        </View>
        <Ionicons name="arrow-forward" size={19} color="#fff" />
      </TouchableOpacity>

      <FriendsQuickPanel
        visible={friendsVisible}
        onClose={() => setFriendsVisible(false)}
        onManageFriends={() => navigation.navigate('Friends')}
        token={token}
        socket={socket}
        user={user}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
  },
  header: {
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerIconButton: {
    width: 44,
    height: 44,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  notificationBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.background,
  },
  notificationBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  friendsQuickButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: '#E7EFEB',
    borderColor: '#C8DAD3',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    marginTop: spacing.sm,
  },
  friendsQuickButtonActive: { backgroundColor: '#E7EFEB', borderColor: '#C8DAD3' },
  friendsQuickButtonText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  friendsQuickButtonTextActive: { color: colors.primary },
  greetingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FCE9E3',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  greeting: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  title: {
    ...typography.title,
    fontSize: 30,
    marginTop: spacing.xs,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  headerHint: {
    ...typography.subtitle,
    marginTop: 3,
  },
  groupCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  groupCountNumber: { color: colors.primary, fontSize: 13, fontWeight: '800' },
  groupCountLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    ...typography.body,
    fontSize: 15,
    fontWeight: '800',
  },
  sectionSubtitle: {
    ...typography.subtitle,
    fontSize: 11,
    marginTop: 2,
  },
  groupList: { flex: 1 },
  groupListContent: { gap: spacing.sm, paddingBottom: spacing.md },
  groupListEmpty: { flexGrow: 1 },
  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  groupIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupIconWarm: {
    backgroundColor: '#FCE9E3',
  },
  groupIconBlue: {
    backgroundColor: '#E8EEF8',
  },
  groupArrow: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupIconText: {
    fontSize: 20,
  },
  groupName: {
    ...typography.body,
    fontWeight: '700',
  },
  groupMeta: {
    ...typography.subtitle,
    fontSize: 12,
  },
  groupMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  chevron: {
    fontSize: 22,
    color: colors.textSecondary,
  },
  emptyBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  emptyIcon: {
    fontSize: 36,
    marginBottom: spacing.sm,
  },
  emptyText: {
    ...typography.subtitle,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorText: {
    ...typography.subtitle,
    color: colors.danger,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: spacing.sm,
  },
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
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  primaryButtonIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: '#DDF0E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonCopy: {
    flex: 1,
  },
  primaryButtonText: {
    ...typography.button,
    color: '#fff',
  },
  primaryButtonHint: {
    color: '#D5E9E3',
    fontSize: 11,
    marginTop: 2,
  },
});