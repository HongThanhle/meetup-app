import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  AccessibilityInfo,
  Animated,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  FlatList,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import FriendsQuickPanel from '../components/FriendsQuickPanel';
import { getApiErrorMessage, getMyGroups, getUnreadNotificationCount } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, spacing, radius, typography, shadow } from '../theme/theme';

function getGroupLook(group) {
  const name = String(group.groupName || '').toLowerCase();
  const type = group.groupType || (
    /cà phê|cafe|coffee/.test(name) ? 'coffee'
      : /ăn|lẩu|nướng|nhà hàng|food/.test(name) ? 'food'
        : /phim|cinema|movie/.test(name) ? 'movie' : 'other'
  );
  const looks = {
    coffee: { icon: 'cafe-outline', card: styles.groupCardGreen, tile: styles.groupIconGreen, color: colors.primary },
    food: { icon: 'restaurant-outline', card: styles.groupCardWarm, tile: styles.groupIconWarm, color: colors.accentText },
    movie: { icon: 'film-outline', card: styles.groupCardBlue, tile: styles.groupIconBlue, color: '#536F94' },
    other: { icon: 'calendar-outline', card: styles.groupCardGreen, tile: styles.groupIconGreen, color: colors.primary },
  };
  return looks[type] || looks.other;
}

function getNextMeetup(groups) {
  return groups
    .filter((group) => group.scheduledAt && new Date(group.scheduledAt).getTime() > Date.now())
    .sort((first, second) => new Date(first.scheduledAt) - new Date(second.scheduledAt))[0] || null;
}

function getMeetupCountdown(scheduledAt) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const meetupDay = new Date(scheduledAt);
  meetupDay.setHours(0, 0, 0, 0);
  const days = Math.max(0, Math.ceil((meetupDay.getTime() - today.getTime()) / 86400000));
  if (days === 0) return 'Hôm nay';
  if (days === 1) return 'Ngày mai';
  return `Còn ${days} ngày`;
}

function MeetupThumbnail({ imageUrl, groupType }) {
  const [failed, setFailed] = useState(false);
  const look = getGroupLook({ groupType });
  return (
    <View style={[styles.upcomingThumbnail, look.tile]}>
      {imageUrl && !failed ? (
        <Image source={{ uri: imageUrl }} style={styles.upcomingImage} onError={() => setFailed(true)} />
      ) : (
        <Ionicons name={look.icon} size={22} color={look.color} />
      )}
    </View>
  );
}

function MemberAvatarStack({ members = [] }) {
  const shown = members.slice(0, 3);
  return (
    <View style={styles.avatarStack}>
      {shown.map((member, index) => {
        const initials = String(member.name || '?').trim().split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase();
        return (
          <View key={member.userId || `${member.name}-${index}`} style={[styles.memberAvatar, index > 0 && styles.memberAvatarOverlap]}>
            <Text style={styles.memberAvatarText}>{initials || '?'}</Text>
          </View>
        );
      })}
      {members.length > 3 && (
        <View style={[styles.memberAvatar, styles.memberAvatarOverlap, styles.memberAvatarMore]}>
          <Text style={styles.memberAvatarText}>+{members.length - 3}</Text>
        </View>
      )}
    </View>
  );
}

function AnimatedGroupCard({ item, index, onPress, reduceMotion }) {
  const look = getGroupLook(item);
  const scale = useRef(new Animated.Value(1)).current;
  const enter = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      enter.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(enter, {
      toValue: 1,
      duration: 240,
      delay: Math.min(index, 5) * 36,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [enter, index, reduceMotion]);
  const animateScale = (toValue) => {
    if (reduceMotion) return;
    Animated.spring(scale, {
      toValue,
      speed: 26,
      bounciness: 3,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={{ opacity: enter, transform: [{ scale }, { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
      <TouchableOpacity
        style={[
          styles.groupCard,
          shadow,
          look.card,
          item.actionRequired && styles.groupCardNeedsAction,
        ]}
        activeOpacity={0.92}
        onPress={onPress}
        onPressIn={() => animateScale(0.98)}
        onPressOut={() => animateScale(1)}
      >
        <View style={[
          styles.groupIcon,
          look.tile,
        ]}>
          <Ionicons name={look.icon} size={20} color={look.color} />
        </View>
        <View style={styles.groupCopy}>
          <View style={styles.groupTitleRow}>
            <Text style={styles.groupName} numberOfLines={1}>{item.groupName}</Text>
            <View style={[styles.statusChip, item.actionRequired && styles.statusChipAction, item.finalizedPlace && styles.statusChipDone]}>
              <Text style={[styles.statusChipText, item.actionRequired && styles.statusChipActionText, item.finalizedPlace && styles.statusChipDoneText]} numberOfLines={1}>
                {item.statusLabel || 'Đang lên kế hoạch'}
              </Text>
            </View>
          </View>
          <Text style={styles.groupNextAction} numberOfLines={1}>{item.nextAction || `${item.memberCount} thành viên`}</Text>
          <View style={styles.groupMetaRow}>
            <MemberAvatarStack members={item.members || []} />
            <Text style={styles.groupMeta}>{item.memberCount} thành viên</Text>
          </View>
        </View>
        <View style={styles.groupArrow}>
          <Ionicons name="arrow-forward" size={17} color={colors.primary} />
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

export default function MyGroupsScreen({ navigation }) {
  const { token, user, socket } = useAuth();
  const [groups, setGroups] = useState([]);
  const [friendsVisible, setFriendsVisible] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const nextMeetup = getNextMeetup(groups);

  React.useEffect(() => {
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

  const fetchGroups = useCallback(async () => {
    try {
      const result = await getMyGroups(token);
      setGroups(result.groups);
      setError(null);
    } catch (err) {
      console.log('Lỗi lấy danh sách nhóm:', err.message);
      setError(getApiErrorMessage(err, 'Không thể tải danh sách nhóm. Vui lòng thử lại.'));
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
      </View>

      <View style={styles.heroCard}>
        <View style={styles.heroTopline}>
          <Text style={styles.heroEyebrow}>LÊN KÈO CÙNG NHAU</Text>
          {!loading && !error && (
            <View style={styles.heroCount}>
              <Ionicons name="people-outline" size={13} color="#EAF5F0" />
              <Text style={styles.heroCountText}>{groups.length} nhóm</Text>
            </View>
          )}
        </View>
        <Text style={styles.heroTitle} numberOfLines={2}>
          {nextMeetup
            ? `${nextMeetup.groupName} · ${getMeetupCountdown(nextMeetup.scheduledAt)}`
            : 'Chưa có lịch hẹn? Lên kèo thôi!'}
        </Text>
        <Text style={styles.heroSubtitle}>
          {nextMeetup
            ? nextMeetup.finalizedPlace?.name
              ? `Điểm hẹn: ${nextMeetup.finalizedPlace.name}`
              : `Cuộc hẹn sắp tới · ${new Date(nextMeetup.scheduledAt).toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric' })}`
            : 'Tạo nhóm mới hoặc mở một nhóm để cùng tìm điểm hẹn.'}
        </Text>
        <View pointerEvents="none" style={styles.heroArtwork}>
          <View style={styles.heroArtworkHalo} />
          <View style={styles.heroCalendar}>
            <Ionicons name="calendar" size={24} color={colors.primary} />
            <View style={styles.heroCalendarDotRow}>
              <View style={styles.heroCalendarDot} />
              <View style={[styles.heroCalendarDot, styles.heroCalendarDotAccent]} />
              <View style={styles.heroCalendarDot} />
            </View>
          </View>
          <View style={styles.heroSparkle}><Ionicons name="sparkles" size={13} color={colors.accentText} /></View>
        </View>
      </View>

      {nextMeetup && (
        <TouchableOpacity
          style={[styles.upcomingCard, shadow]}
          onPress={() => navigation.navigate('GroupStatus', {
            groupId: nextMeetup.groupId,
            groupName: nextMeetup.groupName,
            inviteCode: nextMeetup.inviteCode,
          })}
          accessibilityRole="button"
          accessibilityLabel={`Mở cuộc hẹn ${nextMeetup.groupName}, ${getMeetupCountdown(nextMeetup.scheduledAt)}`}
          activeOpacity={0.88}
        >
          <MeetupThumbnail imageUrl={nextMeetup.finalizedPlace?.imageUrl} groupType={nextMeetup.groupType} />
          <View style={styles.upcomingCopy}>
            <Text style={styles.upcomingEyebrow}>CUỘC HẸN SẮP TỚI</Text>
            <Text style={styles.upcomingTitle} numberOfLines={1}>{nextMeetup.finalizedPlace?.name || nextMeetup.groupName}</Text>
            <Text style={styles.upcomingMeta} numberOfLines={1}>
              {new Date(nextMeetup.scheduledAt).toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric' })}
              {nextMeetup.finalizedPlace?.name ? ` · ${nextMeetup.groupName}` : ' · Chưa chốt địa điểm'}
            </Text>
          </View>
          <View style={styles.countdownChip}>
            <Ionicons name="time-outline" size={12} color={colors.primary} />
            <Text style={styles.countdownText}>{getMeetupCountdown(nextMeetup.scheduledAt)}</Text>
          </View>
        </TouchableOpacity>
      )}

      <View style={styles.sectionHeading}>
        <View>
          <Text style={styles.sectionTitle}>Nhóm của bạn</Text>
          <Text style={styles.sectionSubtitle}>
            {groups.length > 0 ? 'Mở nhóm để xem tiến độ và địa điểm.' : 'Tạo nhóm mới hoặc tham gia bạn bè.'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.friendsQuickButton}
          onPress={() => setFriendsVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Mở bạn bè"
          activeOpacity={0.85}
        >
          <Ionicons name="people-outline" size={16} color={colors.primary} />
          <Text style={styles.friendsQuickButtonText}>Bạn bè</Text>
        </TouchableOpacity>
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
            <AnimatedGroupCard
              item={item}
              index={index}
              reduceMotion={reduceMotion}
              onPress={() =>
                navigation.navigate('GroupStatus', {
                  groupId: item.groupId,
                  groupName: item.groupName,
                  inviteCode: item.inviteCode,
                })
              }
            />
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
                <View style={styles.emptyIllustration}>
                  <Ionicons name="people-outline" size={28} color={colors.primary} />
                </View>
                <Text style={styles.emptyTitle}>Không gian hẹn gặp của bạn đang trống</Text>
                <Text style={styles.emptyText}>
                  Tạo nhóm để lên kế hoạch cùng bạn bè, hoặc tham gia bằng mã mời.
                </Text>
              </View>
            )
          }
        />
      )}

      <TouchableOpacity
        style={styles.fixedCreateButton}
        onPress={() => navigation.navigate('GroupCreateJoin')}
        accessibilityRole="button"
        activeOpacity={0.88}
      >
        <View style={styles.fixedCreateIcon}><Ionicons name="add" size={22} color={colors.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.fixedCreateTitle}>Bắt đầu cuộc hẹn</Text>
          <Text style={styles.fixedCreateSubtitle}>Tạo nhóm hoặc nhập mã mời</Text>
        </View>
        <Ionicons name="arrow-forward" size={20} color="#fff" />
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
    marginTop: spacing.sm,
    marginBottom: spacing.md,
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
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
  },
  friendsQuickButtonText: { color: colors.primary, fontSize: 11, fontWeight: '700' },
  greetingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  greeting: {
    color: colors.accentText,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  heroCard: {
    position: 'relative',
    overflow: 'hidden',
    minHeight: 138,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: 25,
    backgroundColor: colors.primary,
  },
  heroTopline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  heroEyebrow: { color: '#CDE5DC', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  heroCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: '#2A7768',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  heroCountText: { color: '#EAF5F0', fontSize: 11, fontWeight: '700' },
  heroTitle: { maxWidth: '68%', color: '#FFFFFF', fontSize: 21, fontWeight: '900', lineHeight: 26, letterSpacing: -0.4 },
  heroSubtitle: { maxWidth: '68%', color: '#D5E9E3', fontSize: 11, lineHeight: 16, marginTop: 3 },
  heroArtwork: { position: 'absolute', width: 112, height: 118, right: 3, bottom: 1 },
  heroArtworkHalo: {
    position: 'absolute',
    width: 102,
    height: 102,
    right: -4,
    bottom: -12,
    borderRadius: 51,
    backgroundColor: '#2A7768',
  },
  heroCalendar: {
    position: 'absolute',
    right: 18,
    bottom: 14,
    width: 57,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 16,
    backgroundColor: '#F8FCFA',
    transform: [{ rotate: '7deg' }],
  },
  heroCalendarDotRow: { flexDirection: 'row', gap: 4 },
  heroCalendarDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#8DBBA9' },
  heroCalendarDotAccent: { backgroundColor: colors.accent },
  heroSparkle: {
    position: 'absolute',
    right: 5,
    top: 12,
    width: 25,
    height: 25,
    borderRadius: 13,
    backgroundColor: colors.sunshineSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upcomingCard: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: spacing.md, padding: 9, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  upcomingThumbnail: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  upcomingImage: { width: '100%', height: '100%' },
  upcomingCopy: { flex: 1, minWidth: 0, gap: 2 },
  upcomingEyebrow: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  upcomingTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '800' },
  upcomingMeta: { color: colors.textSecondary, fontSize: 10 },
  countdownChip: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius.pill, backgroundColor: colors.primarySoft, paddingHorizontal: 7, paddingVertical: 5 },
  countdownText: { color: colors.primary, fontSize: 9, fontWeight: '800' },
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
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderLeftWidth: 4,
  },
  groupCardGreen: { backgroundColor: '#F0F6F2', borderLeftColor: colors.primary },
  groupCardWarm: { backgroundColor: '#FFF2ED', borderLeftColor: '#D97A5F' },
  groupCardBlue: { backgroundColor: '#EFF3F9', borderLeftColor: '#7892B3' },
  groupCardNeedsAction: { borderColor: colors.primary, borderWidth: 1.5 },
  groupIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupIconGreen: { backgroundColor: colors.primarySoft },
  groupIconWarm: { backgroundColor: '#FCE9E3' },
  groupIconBlue: { backgroundColor: '#E8EFF9' },
  groupCopy: { flex: 1, justifyContent: 'center', gap: 3, minWidth: 0 },
  groupTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusChip: { maxWidth: 104, borderRadius: radius.pill, backgroundColor: '#E8EFEC', paddingHorizontal: 7, paddingVertical: 3 },
  statusChipText: { color: colors.textSecondary, fontSize: 9, fontWeight: '800' },
  statusChipAction: { backgroundColor: '#DDEFE8' },
  statusChipActionText: { color: colors.primary },
  statusChipDone: { backgroundColor: '#E9F2E6' },
  statusChipDoneText: { color: '#4F7B58' },
  groupNextAction: { color: colors.textSecondary, fontSize: 10, fontWeight: '600' },
  groupArrow: {
    width: 34,
    height: 34,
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
  groupMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  avatarStack: { flexDirection: 'row', alignItems: 'center', marginRight: 1 },
  memberAvatar: { width: 23, height: 23, borderRadius: 12, backgroundColor: '#D8ECE4', borderWidth: 1.5, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  memberAvatarOverlap: { marginLeft: -6 },
  memberAvatarMore: { backgroundColor: '#E7ECE9' },
  memberAvatarText: { color: colors.primary, fontSize: 8, fontWeight: '800' },
  chevron: {
    fontSize: 22,
    color: colors.textSecondary,
  },
  emptyBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    padding: spacing.lg,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  emptyIllustration: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    marginBottom: spacing.sm,
  },
  emptyTitle: { ...typography.body, fontWeight: '800', textAlign: 'center' },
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
  fixedCreateButton: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primary,
  },
  fixedCreateIcon: { width: 38, height: 38, borderRadius: radius.pill, backgroundColor: '#E2F1EB', alignItems: 'center', justifyContent: 'center' },
  fixedCreateTitle: { color: '#fff', fontSize: 13, fontWeight: '800' },
  fixedCreateSubtitle: { color: '#D5E9E3', fontSize: 10, marginTop: 2 },
});
