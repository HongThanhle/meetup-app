import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Animated,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  Linking,
  Share,
  TextInput,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import {
  acceptFriendRequest,
  getFriends,
  getGroupStatus,
  inviteFriendToGroup,
  leaveGroup,
  sendFriendRequest,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, spacing, radius, typography, shadow } from '../theme/theme';

const POLL_INTERVAL_MS = 60000;

function initials(name = '') {
  return name.trim().charAt(0).toUpperCase() || '?';
}

export default function GroupStatusScreen({ route, navigation }) {
  const { groupId, groupName, inviteCode } = route.params;
  const { token, user, socket } = useAuth();
  const [members, setMembers] = useState([]);
  const [friendConnections, setFriendConnections] = useState({});
  const [friends, setFriends] = useState([]);
  const [friendsModalVisible, setFriendsModalVisible] = useState(false);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendsQuery, setFriendsQuery] = useState('');
  const [invitingFriendIds, setInvitingFriendIds] = useState([]);
  const [invitedFriendIds, setInvitedFriendIds] = useState([]);
  const [finalizedPlace, setFinalizedPlace] = useState(null);
  const [voteCount, setVoteCount] = useState(0);
  const [socketConnected, setSocketConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const statusRequestInFlight = useRef(false);
  const progressAnimation = useRef(new Animated.Value(0)).current;
  const finalizedCardAnimation = useRef(new Animated.Value(0)).current;
  const finalizedAnimationKey = useRef(null);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => { if (mounted) setReduceMotion(enabled); })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription?.remove();
    };
  }, []);

  const fetchStatus = useCallback(async () => {
    if (statusRequestInFlight.current) return;
    statusRequestInFlight.current = true;
    try {
      const result = await getGroupStatus(token, groupId);
      setMembers(result.members);
      setVoteCount(result.voteCount || 0);
      setFinalizedPlace(result.finalizedPlace || null);
      setError(null);
    } catch (err) {
      console.log('Lỗi lấy trạng thái nhóm:', err.message);
      setError('Không thể cập nhật trạng thái nhóm.');
    } finally {
      statusRequestInFlight.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, groupId]);

  const refreshStatus = useCallback(() => {
    setRefreshing(true);
    fetchStatus();
  }, [fetchStatus]);

  useFocusEffect(
    useCallback(() => {
      fetchStatus();
      const interval = setInterval(() => {
        if (AppState.currentState === 'active') fetchStatus();
      }, POLL_INTERVAL_MS);
      const appStateSubscription = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') fetchStatus();
      });
      return () => {
        clearInterval(interval);
        appStateSubscription.remove();
      };
    }, [fetchStatus])
  );

  useEffect(() => {
    if (!socket) return undefined;
    const onGroupUpdated = (update) => {
      if (String(update?.groupId) === String(groupId)) fetchStatus();
    };
    socket.on('group:updated', onGroupUpdated);
    return () => socket.off('group:updated', onGroupUpdated);
  }, [socket, groupId, fetchStatus]);

  const fetchFriendConnections = useCallback(async () => {
    try {
      const result = await getFriends(token);
      const connections = {};
      result.friends.forEach((friend) => {
        connections[friend.userId] = { status: 'accepted' };
      });
      result.incomingRequests.forEach((request) => {
        connections[request.userId] = {
          status: 'incoming',
          friendshipId: request.friendshipId,
        };
      });
      result.outgoingRequests.forEach((request) => {
        connections[request.userId] = {
          status: 'outgoing',
          friendshipId: request.friendshipId,
        };
      });
      setFriendConnections(connections);
    } catch (err) {
      console.log('Lỗi lấy trạng thái kết bạn:', err.message);
    }
  }, [token]);

  const fetchFriends = useCallback(async () => {
    setFriendsLoading(true);
    try {
      const result = await getFriends(token);
      setFriends(result.friends);
      setFriendConnections((current) => {
        const connections = { ...current };
        result.friends.forEach((friend) => {
          connections[friend.userId] = { status: 'accepted' };
        });
        return connections;
      });
    } catch (err) {
      Alert.alert('Không tải được bạn bè', err.response?.data?.error || err.message);
    } finally {
      setFriendsLoading(false);
    }
  }, [token]);

  const inviteFriend = async (friend) => {
    setInvitingFriendIds((current) => [...current, friend.userId]);
    try {
      await inviteFriendToGroup(token, { groupId, toUserId: friend.userId });
      setInvitedFriendIds((current) => (
        current.includes(friend.userId) ? current : [...current, friend.userId]
      ));
      Alert.alert('Đã mời vào nhóm', `Đã gửi lời mời tham gia "${groupName}" cho ${friend.name}.`);
    } catch (err) {
      Alert.alert('Không gửi được lời mời', err.response?.data?.error || err.message);
    } finally {
      setInvitingFriendIds((current) => current.filter((userId) => userId !== friend.userId));
    }
  };

  const openFriendsModal = () => {
    setFriendsModalVisible(true);
    fetchFriends();
  };

  const currentMemberIds = new Set(members.map((member) => member.userId));
  const availableFriends = friends.filter((friend) => (
    !currentMemberIds.has(friend.userId)
      && friend.name.toLowerCase().includes(friendsQuery.trim().toLowerCase())
  ));

  useFocusEffect(
    useCallback(() => {
      fetchFriendConnections();
    }, [fetchFriendConnections])
  );

  useEffect(() => {
    if (!socket) return undefined;
    socket.on('friend:request', fetchFriendConnections);
    socket.on('friend:accepted', fetchFriendConnections);
    socket.on('friend:removed', fetchFriendConnections);
    return () => {
      socket.off('friend:request', fetchFriendConnections);
      socket.off('friend:accepted', fetchFriendConnections);
      socket.off('friend:removed', fetchFriendConnections);
    };
  }, [socket, fetchFriendConnections]);

  const requestFriendship = async (member) => {
    try {
      await sendFriendRequest(token, { userId: member.userId });
      await fetchFriendConnections();
      Alert.alert('Đã gửi lời mời', `Lời mời kết bạn đã được gửi đến ${member.name}.`);
    } catch (err) {
      Alert.alert('Không gửi được lời mời', err.response?.data?.error || err.message);
    }
  };

  const acceptFriendship = async (member, friendshipId) => {
    try {
      await acceptFriendRequest(token, friendshipId);
      await fetchFriendConnections();
      Alert.alert('Đã kết bạn', `Bạn và ${member.name} đã trở thành bạn bè.`);
    } catch (err) {
      Alert.alert('Không chấp nhận được', err.response?.data?.error || err.message);
    }
  };

  const submittedCount = members.filter((m) => m.hasSubmitted).length;
  const progressRatio = members.length > 0 ? submittedCount / members.length : 0;
  useEffect(() => {
    progressAnimation.stopAnimation();
    if (reduceMotion) {
      progressAnimation.setValue(progressRatio);
      return undefined;
    }
    const animation = Animated.timing(progressAnimation, {
      toValue: progressRatio,
      duration: 320,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [progressAnimation, progressRatio, reduceMotion]);

  useEffect(() => {
    finalizedCardAnimation.stopAnimation();
    if (!finalizedPlace) {
      finalizedAnimationKey.current = null;
      finalizedCardAnimation.setValue(0);
      return undefined;
    }
    const placeKey = String(finalizedPlace.id || finalizedPlace.placeId || finalizedPlace.name);
    if (finalizedAnimationKey.current === placeKey) {
      if (reduceMotion) finalizedCardAnimation.setValue(1);
      return undefined;
    }
    finalizedAnimationKey.current = placeKey;
    if (reduceMotion) {
      finalizedCardAnimation.setValue(1);
      return undefined;
    }
    finalizedCardAnimation.setValue(0);
    const animation = Animated.timing(finalizedCardAnimation, {
      toValue: 1,
      duration: 260,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [finalizedCardAnimation, finalizedPlace, reduceMotion]);

  const progressWidth = progressAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });
  const finalizedCardMotion = {
    opacity: finalizedCardAnimation,
    transform: [{
      translateY: finalizedCardAnimation.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }),
    }],
  };
  const allLocationsShared = members.length > 0 && submittedCount === members.length;
  const currentUserId = String(user?.id || user?._id || '');
  const currentUserMember = members.find((member) => member.userId === currentUserId);
  const currentUserSubmitted = Boolean(currentUserMember?.hasSubmitted);
  const workflowCurrentIndex = finalizedPlace ? 4 : !allLocationsShared ? 1 : voteCount > 0 ? 3 : 2;
  const workflowSteps = [
    { title: 'Tạo nhóm', shortTitle: 'Nhóm', hint: 'Nhóm đã sẵn sàng' },
    {
      title: 'Chia sẻ vị trí',
      shortTitle: 'Vị trí',
      hint: currentUserSubmitted
        ? `${submittedCount}/${members.length} thành viên đã gửi vị trí`
        : 'Gửi vị trí của bạn để bắt đầu',
    },
    {
      title: 'Chọn địa điểm',
      shortTitle: 'Chọn quán',
      hint: !allLocationsShared
        ? 'Mở khi mọi thành viên đã chia sẻ vị trí'
        : voteCount > 0 ? 'Địa điểm đã được đưa ra bình chọn' : 'Mở danh sách gợi ý quanh điểm trung tâm',
    },
    {
      title: 'Bình chọn',
      shortTitle: 'Bình chọn',
      hint: voteCount > 0 ? `${voteCount} lượt bình chọn` : 'Chọn địa điểm bạn muốn gặp',
    },
    {
      title: 'Chốt cuộc hẹn',
      shortTitle: 'Chốt',
      hint: finalizedPlace ? 'Địa điểm đã được chốt' : 'Trưởng nhóm chọn điểm hẹn cuối cùng',
    },
  ];
  const statusTitle = finalizedPlace
    ? 'Địa điểm đã chốt'
    : allLocationsShared
      ? 'Đã đủ vị trí'
      : submittedCount > 0
        ? 'Đang tập hợp vị trí'
        : 'Bắt đầu cuộc hẹn';
  const statusDescription = finalizedPlace
    ? 'Cả nhóm đã sẵn sàng cho cuộc hẹn.'
    : allLocationsShared
      ? 'Mọi người đã chia sẻ vị trí. Cùng xem gợi ý và bình chọn nhé.'
      : submittedCount > 0
        ? `Đã có ${submittedCount}/${members.length} người chia sẻ vị trí.`
        : 'Mời thành viên chia sẻ vị trí để tìm điểm hẹn.';

  useEffect(() => {
    if (!socket) {
      setSocketConnected(false);
      return undefined;
    }
    const updateConnection = () => setSocketConnected(Boolean(socket.connected));
    socket.on('connect', updateConnection);
    socket.on('disconnect', updateConnection);
    updateConnection();
    return () => {
      socket.off('connect', updateConnection);
      socket.off('disconnect', updateConnection);
    };
  }, [socket]);

  const openFinalizedPlace = async () => {
    if (!finalizedPlace) return;

    const query = Number.isFinite(finalizedPlace.lat) && Number.isFinite(finalizedPlace.lng)
      ? `${finalizedPlace.lat},${finalizedPlace.lng}`
      : `${finalizedPlace.name} ${finalizedPlace.address || ''}`.trim();
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

    try {
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert('Không mở được bản đồ', err.message || 'Vui lòng thử lại.');
    }
  };

  const copyInviteCode = async () => {
    if (!inviteCode) {
      Alert.alert('Không có mã mời', 'Nhóm này hiện chưa có mã mời.');
      return;
    }

    try {
      await Clipboard.setStringAsync(inviteCode);
      Alert.alert('Đã sao chép', 'Mã mời đã được sao chép vào bộ nhớ tạm.');
    } catch (err) {
      Alert.alert('Không sao chép được mã mời', err.message || 'Vui lòng thử lại.');
    }
  };

  const shareInviteCode = async () => {
    if (!inviteCode) return;
    try {
      await Share.share({
        message: `Tham gia nhóm "${groupName}" trên Điểm Hẹn bằng mã mời: ${inviteCode}`,
      });
    } catch (err) {
      Alert.alert('Không chia sẻ được mã mời', err.message || 'Vui lòng thử lại.');
    }
  };

  const handleLeaveGroup = () => {
    const currentMember = members.find((member) => member.userId === String(user?.id));
    const isLastMember = members.length === 1;
    const confirmationMessage = currentMember?.isLeader
      ? isLastMember
        ? `Bạn là thành viên cuối cùng. Khi rời, "${groupName}" cùng vị trí và bình chọn sẽ bị xóa.`
        : `Bạn là trưởng nhóm. Quyền trưởng nhóm sẽ được chuyển cho thành viên tham gia sớm nhất trước khi bạn rời nhóm.`
      : `Bạn sẽ không còn thấy "${groupName}" trong danh sách nhóm nữa.`;

    Alert.alert(
      'Rời nhóm?',
      confirmationMessage,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Rời nhóm',
          style: 'destructive',
          onPress: async () => {
            setLeaving(true);
            try {
              const result = await leaveGroup(token, { groupId });
              // Quay về màn hình danh sách nhóm, xóa hẳn màn hình nhóm này khỏi lịch sử điều hướng
              navigation.reset({ index: 0, routes: [{ name: 'MyGroups' }] });
              if (result.newLeader) {
                Alert.alert('Đã chuyển trưởng nhóm', `${result.newLeader} hiện là trưởng nhóm mới.`);
              } else if (result.groupDeleted) {
                Alert.alert('Đã xóa nhóm', 'Nhóm và dữ liệu vị trí, bình chọn đã được xóa.');
              }
            } catch (err) {
              Alert.alert('Lỗi', err.response?.data?.error || err.message);
              setLeaving(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={members}
        keyExtractor={(item) => item.userId}
        style={styles.contentList}
        contentContainerStyle={styles.contentListContainer}
        refreshControl={(
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refreshStatus}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        )}
        ListHeaderComponent={(
          <View>
            <View style={[styles.overviewCard, shadow]}>
              <View style={styles.overviewTopRow}>
                <View style={styles.overviewMembers} accessibilityLabel={`${members.length} thành viên trong nhóm`}>
                  <View style={styles.avatarStack}>
                    {members.slice(0, 3).map((member, index) => (
                      <View
                        key={member.userId}
                        style={[
                          styles.avatarStackItem,
                          index > 0 && styles.avatarStackOverlap,
                          member.hasSubmitted ? styles.avatarStackSubmitted : styles.avatarStackWaiting,
                        ]}
                      >
                        <Text style={styles.avatarStackInitial}>{initials(member.name)}</Text>
                      </View>
                    ))}
                    {members.length > 3 && (
                      <View style={[styles.avatarStackItem, styles.avatarStackMore, styles.avatarStackOverlap]}>
                        <Text style={styles.avatarStackMoreText}>+{members.length - 3}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.overviewMemberCount}>{members.length} người</Text>
                </View>
                <View style={styles.statusBadge}>
                  <View style={[styles.statusDot, finalizedPlace && styles.statusDotDone]} />
                  <Text style={styles.statusBadgeText}>{statusTitle}</Text>
                </View>
              </View>
              <Text style={styles.title}>{groupName}</Text>
              <Text style={styles.overviewDescription}>{statusDescription}</Text>

              {inviteCode && (
                <View style={styles.inviteCodeBlock}>
                  <View>
                    <Text style={styles.codeLabel}>MÃ MỜI NHÓM</Text>
                    <Text style={styles.codeValue}>{inviteCode}</Text>
                  </View>
                  <View style={styles.inviteActions}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Chia sẻ mã mời"
                      style={[styles.copyInviteButton, styles.shareInviteButton]}
                      onPress={shareInviteCode}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="share-outline" size={15} color={colors.primary} />
                      <Text style={styles.shareInviteButtonText}>Chia sẻ</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Sao chép mã mời"
                      style={styles.copyInviteButton}
                      onPress={copyInviteCode}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="copy-outline" size={15} color="#fff" />
                      <Text style={styles.copyInviteButtonText}>Sao chép</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>

            {!finalizedPlace && (
            <View style={[styles.progressBlock, shadow]}>
              <View style={styles.progressHeader}>
                <View style={styles.progressCopy}>
                  <Text style={styles.progressLabel}>Tiến độ chia sẻ vị trí</Text>
                  <Text style={styles.progressHint}>
                    {allLocationsShared ? 'Mọi người đã sẵn sàng' : 'Vị trí thành viên'}
                  </Text>
                </View>
                <Text style={styles.progressCount}>{submittedCount}/{members.length}</Text>
              </View>
              <View
                style={styles.progressTrack}
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: Math.max(members.length, 1), now: submittedCount }}
              >
                <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
              </View>
              <View style={styles.connectionStatus}>
                <View style={[styles.connectionDot, socketConnected && styles.connectionDotOnline]} />
                <Text style={styles.connectionStatusText}>
                  {socketConnected ? 'Trực tiếp' : 'Tự làm mới'}
                </Text>
              </View>

            <View style={styles.workflowCompact}>
              <View style={styles.workflowSegments}>
                {workflowSteps.map((step, index) => {
                  const isComplete = Boolean(finalizedPlace) || index < workflowCurrentIndex;
                  const isCurrent = !finalizedPlace && index === workflowCurrentIndex;
                  return (
                    <View
                      key={step.title}
                      style={[
                        styles.workflowSegment,
                        isComplete && styles.workflowSegmentComplete,
                        isCurrent && styles.workflowSegmentCurrent,
                      ]}
                    />
                  );
                })}
              </View>
              <View style={styles.workflowLabels}>
                {workflowSteps.map((step, index) => {
                  const isComplete = Boolean(finalizedPlace) || index < workflowCurrentIndex;
                  const isCurrent = !finalizedPlace && index === workflowCurrentIndex;
                  return (
                    <Text
                      key={step.title}
                      numberOfLines={1}
                      style={[
                        styles.workflowLabel,
                        isComplete && styles.workflowLabelComplete,
                        isCurrent && styles.workflowLabelCurrent,
                      ]}
                    >
                      {step.shortTitle}
                    </Text>
                  );
                })}
              </View>
              <Text style={styles.workflowCurrentHint} numberOfLines={2}>
                {finalizedPlace
                  ? 'Cuộc hẹn đã hoàn tất'
                  : `Bước ${workflowCurrentIndex + 1}/5 · ${workflowSteps[workflowCurrentIndex].title}`}
              </Text>
            </View>
            </View>
            )}

            {error && members.length > 0 && (
              <View style={styles.warningBanner}>
                <Ionicons name="cloud-offline-outline" size={16} color={colors.danger} />
                <Text style={styles.warningText}>{error} Đang hiển thị dữ liệu gần nhất.</Text>
              </View>
            )}

            {finalizedPlace && (
              <Animated.View style={[styles.finalizedCard, shadow, finalizedCardMotion]}>
                <View style={styles.finalizedHeading}>
                  <View style={styles.finalizedIcon}>
                    <Ionicons name="checkmark" size={20} color="#fff" />
                  </View>
                  <View style={styles.finalizedDetails}>
                    <Text style={styles.finalizedLabel}>ĐIỂM HẸN ĐÃ CHỐT</Text>
                    <Text style={styles.finalizedName}>{finalizedPlace.name}</Text>
                  </View>
                </View>
                {finalizedPlace.address ? (
                  <Text style={styles.finalizedAddress} numberOfLines={2}>{finalizedPlace.address}</Text>
                ) : null}
              </Animated.View>
            )}

            <View style={styles.memberHeading}>
              <View style={styles.memberHeadingCopy}>
                <Text style={styles.memberHeadingTitle}>Thành viên nhóm</Text>
                {!finalizedPlace && (
                  <Text style={styles.memberHeadingHint}>Theo dõi ai đã chia sẻ vị trí</Text>
                )}
              </View>
              <Text style={styles.memberHeadingCount}>{members.length}</Text>
              <TouchableOpacity
                style={styles.inviteFriendsButton}
                onPress={openFriendsModal}
                accessibilityRole="button"
                accessibilityLabel="Mời bạn bè vào nhóm"
                activeOpacity={0.85}
              >
                <Ionicons name="person-add-outline" size={16} color="#fff" />
                <Text style={styles.inviteFriendsButtonText}>Mời bạn</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={[styles.memberRow, shadow]}>
            <View style={styles.avatarWrap}>
              <View style={[styles.avatar, item.isLeader && styles.leaderAvatar]}>
                <Text style={styles.avatarText}>{initials(item.name)}</Text>
              </View>
              <View style={[styles.avatarStatusDot, item.hasSubmitted && styles.avatarStatusDotDone]} />
            </View>
            <View style={styles.memberIdentity}>
              <View style={styles.memberNameRow}>
                <Text style={styles.memberName} numberOfLines={1}>{item.name}</Text>
                {item.userId === currentUserId && (
                  <Text style={styles.youLabel}>Bạn</Text>
                )}
              </View>
              <View style={[styles.rolePill, item.isLeader && styles.leaderPill]}>
                <Text style={[styles.roleText, item.isLeader && styles.leaderText]}>
                  {item.isLeader ? 'Trưởng nhóm' : 'Thành viên'}
                </Text>
              </View>
              {item.userId !== String(user?.id || user?._id) && (
                <FriendshipAction
                  connection={friendConnections[item.userId]}
                  onAdd={() => requestFriendship(item)}
                  onAccept={() => acceptFriendship(item, friendConnections[item.userId]?.friendshipId)}
                />
              )}
            </View>
            <View style={[
              styles.memberStatus,
              item.hasSubmitted ? styles.memberStatusDone : styles.memberStatusPending,
            ]}>
              <Ionicons
                name={item.hasSubmitted ? 'checkmark-circle' : 'time-outline'}
                size={14}
                color={item.hasSubmitted ? colors.success : colors.textSecondary}
              />
              <Text style={[
                styles.memberStatusText,
                item.hasSubmitted ? styles.memberStatusTextDone : styles.memberStatusTextPending,
              ]}>
                {item.hasSubmitted ? 'Đã gửi' : 'Đang chờ'}
              </Text>
            </View>
          </View>
        )}
        ListEmptyComponent={(
          <View style={[styles.emptyBlock, shadow]}>
            {loading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <>
                <Ionicons
                  name={error ? 'cloud-offline-outline' : 'people-outline'}
                  size={30}
                  color={error ? colors.danger : colors.textSecondary}
                />
                <Text style={[styles.emptyText, error && styles.emptyErrorText]}>
                  {error || 'Nhóm chưa có thành viên nào.'}
                </Text>
                {error && (
                  <TouchableOpacity style={styles.retryButton} onPress={refreshStatus} activeOpacity={0.85}>
                    <Ionicons name="refresh" size={16} color={colors.primary} />
                    <Text style={styles.retryText}>Thử lại</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        )}
        ListFooterComponent={(
          <View>
            <TouchableOpacity
              onPress={handleLeaveGroup}
              disabled={leaving}
              style={styles.leaveRow}
              activeOpacity={0.75}
            >
              {leaving ? (
                <ActivityIndicator color={colors.danger} size="small" />
              ) : (
                <>
                  <Ionicons name="exit-outline" size={16} color={colors.danger} />
                  <Text style={styles.leaveText}>Rời nhóm</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
      />
      <View style={styles.actionRow}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.primaryButton, finalizedPlace && styles.primaryButtonMap]}
          onPress={() => (
            finalizedPlace
              ? openFinalizedPlace()
              : navigation.navigate('LocationInput', { groupId })
          )}
          activeOpacity={0.85}
        >
          <Ionicons name={finalizedPlace ? 'map' : currentUserSubmitted ? 'refresh' : 'navigate'} size={18} color="#fff" />
          <Text style={styles.primaryButtonText} numberOfLines={1}>
            {finalizedPlace ? 'Mở địa điểm' : currentUserSubmitted ? 'Cập nhật vị trí' : 'Gửi vị trí của bạn'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ disabled: !allLocationsShared }}
          style={[styles.secondaryButton, !allLocationsShared && styles.secondaryButtonDisabled]}
          onPress={() => navigation.navigate('Suggestion', { groupId })}
          disabled={!allLocationsShared}
          activeOpacity={0.85}
        >
          <Ionicons
            name={allLocationsShared ? 'cafe' : 'time-outline'}
            size={18}
            color={allLocationsShared ? colors.success : colors.textSecondary}
          />
          <Text style={[styles.secondaryButtonText, !allLocationsShared && styles.secondaryButtonTextDisabled]} numberOfLines={1}>
            {allLocationsShared ? 'Gợi ý điểm hẹn' : 'Chờ đủ vị trí'}
          </Text>
        </TouchableOpacity>
      </View>
      <Modal
        visible={friendsModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFriendsModalVisible(false)}
      >
        <View style={styles.inviteModal}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setFriendsModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Đóng danh sách bạn bè"
          />
          <View style={[styles.invitePanel, shadow]}>
            <View style={styles.invitePanelHeader}>
              <View style={styles.invitePanelCopy}>
                <Text style={styles.invitePanelTitle}>Mời bạn vào nhóm</Text>
                <Text style={styles.invitePanelSubtitle} numberOfLines={1}>{groupName}</Text>
              </View>
              <TouchableOpacity
                style={styles.inviteCloseButton}
                onPress={() => setFriendsModalVisible(false)}
                accessibilityLabel="Đóng danh sách bạn bè"
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <View style={styles.inviteSearch}>
              <Ionicons name="search" size={18} color={colors.textSecondary} />
              <TextInput
                style={styles.inviteSearchInput}
                value={friendsQuery}
                onChangeText={setFriendsQuery}
                placeholder="Tìm bạn bè"
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            {friendsLoading ? (
              <ActivityIndicator style={styles.inviteLoading} color={colors.primary} />
            ) : friends.length === 0 ? (
              <View style={styles.inviteEmpty}>
                <Ionicons name="people-outline" size={32} color={colors.textSecondary} />
                <Text style={styles.inviteEmptyText}>
                  Bạn chưa có bạn bè để mời. Hãy kết bạn trước trong mục Bạn bè.
                </Text>
              </View>
            ) : availableFriends.length === 0 ? (
              <View style={styles.inviteEmpty}>
                <Text style={styles.inviteEmptyText}>
                  {friends.some((friend) => !currentMemberIds.has(friend.userId))
                    ? 'Không tìm thấy bạn bè phù hợp.'
                    : 'Tất cả bạn bè đã ở trong nhóm.'}
                </Text>
              </View>
            ) : (
              <FlatList
                data={availableFriends}
                keyExtractor={(friend) => friend.userId}
                style={styles.inviteFriendsList}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => {
                  const isInviting = invitingFriendIds.includes(item.userId);
                  const wasInvited = invitedFriendIds.includes(item.userId);
                  return (
                    <View style={styles.inviteFriendRow}>
                      <View style={styles.inviteFriendAvatar}>
                        <Text style={styles.inviteFriendInitial}>{initials(item.name)}</Text>
                        <View style={[
                          styles.inviteFriendPresence,
                          item.status === 'online' && styles.inviteFriendPresenceOnline,
                        ]} />
                      </View>
                      <View style={styles.inviteFriendCopy}>
                        <Text style={styles.inviteFriendName} numberOfLines={1}>{item.name}</Text>
                        <Text style={[
                          styles.inviteFriendStatus,
                          item.status === 'online' && styles.inviteFriendStatusOnline,
                        ]}>
                          {item.status === 'online' ? 'Đang online' : 'Offline'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.inviteActionButton, wasInvited && styles.inviteActionButtonDone]}
                        onPress={() => inviteFriend(item)}
                        disabled={isInviting || wasInvited}
                        activeOpacity={0.85}
                      >
                        {isInviting ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <>
                            <Ionicons
                              name={wasInvited ? 'checkmark' : 'person-add-outline'}
                              size={14}
                              color={wasInvited ? colors.success : '#fff'}
                            />
                            <Text style={[
                              styles.inviteActionText,
                              wasInvited && styles.inviteActionTextDone,
                            ]}>
                              {wasInvited ? 'Đã mời' : 'Mời'}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>
                  );
                }}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function FriendshipAction({ connection, onAdd, onAccept }) {
  if (connection?.status === 'accepted') {
    return (
      <View style={[styles.friendshipButton, styles.friendshipButtonStatic]}>
        <Ionicons name="checkmark" size={12} color={colors.success} />
        <Text style={[styles.friendshipButtonText, styles.friendshipButtonStaticText]}>Bạn bè</Text>
      </View>
    );
  }

  if (connection?.status === 'outgoing') {
    return (
      <View style={[styles.friendshipButton, styles.friendshipButtonStatic]}>
        <Ionicons name="time-outline" size={12} color={colors.textSecondary} />
        <Text style={[styles.friendshipButtonText, styles.friendshipButtonStaticText]}>Đã gửi</Text>
      </View>
    );
  }

  if (connection?.status === 'incoming') {
    return (
      <TouchableOpacity
        style={styles.friendshipButton}
        onPress={onAccept}
        accessibilityRole="button"
        accessibilityLabel="Chấp nhận lời mời kết bạn"
        activeOpacity={0.8}
      >
        <Ionicons name="checkmark" size={12} color="#fff" />
        <Text style={styles.friendshipButtonText}>Chấp nhận</Text>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={styles.friendshipButton}
      onPress={onAdd}
      accessibilityRole="button"
      accessibilityLabel="Gửi lời mời kết bạn"
      activeOpacity={0.8}
    >
      <Ionicons name="person-add-outline" size={12} color="#fff" />
      <Text style={styles.friendshipButtonText}>Kết bạn</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
  },
  contentList: {
    flex: 1,
  },
  contentListContainer: {
    paddingBottom: spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    backgroundColor: colors.background,
  },
  overviewCard: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginTop: spacing.xs,
  },
  overviewTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 36,
  },
  overviewMembers: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatarStack: { flexDirection: 'row', alignItems: 'center' },
  avatarStackItem: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarStackOverlap: { marginLeft: -8 },
  avatarStackSubmitted: { backgroundColor: colors.primarySoft },
  avatarStackWaiting: { backgroundColor: colors.accentSoft },
  avatarStackInitial: { color: colors.textPrimary, fontSize: 10, fontWeight: '800' },
  avatarStackMore: { backgroundColor: '#FFFFFF', borderColor: colors.primary },
  avatarStackMoreText: { color: colors.primary, fontSize: 9, fontWeight: '900' },
  overviewMemberCount: { color: '#E7F2EE', fontSize: 11, fontWeight: '700' },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF24',
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.sunshine,
  },
  statusDotDone: {
    backgroundColor: colors.primarySoft,
  },
  statusBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  title: {
    fontSize: 21,
    fontFamily: 'BeVietnamPro_700Bold',
    color: '#fff',
    textAlign: 'left',
    marginTop: spacing.sm,
  },
  overviewDescription: {
    color: '#D5E9E3',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  inviteCodeBlock: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#FFFFFF33',
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
  },
  codeLabel: {
    color: '#D5E9E3',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  codeValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: 3,
    marginTop: 2,
  },
  copyInviteButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#FFFFFF80',
    borderRadius: radius.sm,
    backgroundColor: '#FFFFFF1A',
    paddingHorizontal: spacing.sm,
  },
  inviteActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  shareInviteButton: { backgroundColor: '#fff', borderColor: '#fff' },
  shareInviteButtonText: { color: colors.primary, fontSize: 11, fontWeight: '800' },
  copyInviteButtonText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
  },
  finalizedCard: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.success,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  finalizedHeading: {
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
  finalizedDetails: {
    flex: 1,
  },
  finalizedLabel: {
    color: colors.success,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  finalizedName: {
    ...typography.body,
    fontWeight: '800',
    marginTop: 2,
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
    borderRadius: radius.sm,
    backgroundColor: '#FFFFFFB8',
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
  },
  finalizedMapButtonText: {
    flex: 1,
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  progressBlock: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  progressCopy: {
    flex: 1,
  },
  progressLabel: {
    ...typography.body,
    fontWeight: '700',
  },
  progressHint: {
    ...typography.subtitle,
    fontSize: 11,
    marginTop: 2,
  },
  progressCount: {
    color: colors.primary,
    fontSize: 22,
    fontWeight: '800',
    marginLeft: spacing.sm,
  },
  progressTrack: {
    height: 8,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.success,
    borderRadius: radius.pill,
  },
  personalProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  personalProgressText: {
    ...typography.body,
    fontSize: 13,
    fontWeight: '700',
  },
  personalProgressPending: { color: colors.accentText },
  waitingMembersText: {
    ...typography.subtitle,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
    marginLeft: 23,
  },
  connectionStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
  },
  connectionDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  connectionDotOnline: { backgroundColor: colors.success },
  connectionStatusText: { ...typography.subtitle, fontSize: 11 },
  workflowCompact: { marginTop: spacing.md },
  workflowSegments: { flexDirection: 'row', gap: 4 },
  workflowSegment: {
    flex: 1,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  workflowSegmentComplete: { backgroundColor: colors.success },
  workflowSegmentCurrent: { backgroundColor: colors.primary },
  workflowLabels: { flexDirection: 'row', marginTop: 6 },
  workflowLabel: {
    flex: 1,
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '600',
  },
  workflowLabelComplete: { color: colors.success },
  workflowLabelCurrent: { color: colors.primary, fontWeight: '800' },
  workflowCurrentHint: {
    ...typography.subtitle,
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  memberHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  memberHeadingCopy: { flex: 1 },
  memberHeadingTitle: { ...typography.body, fontWeight: '800' },
  memberHeadingHint: {
    ...typography.subtitle,
    fontSize: 11,
    marginTop: 2,
  },
  memberHeadingCount: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  inviteFriendsButton: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  inviteFriendsButtonText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  inviteModal: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
    backgroundColor: 'rgba(12, 24, 21, 0.48)',
  },
  invitePanel: {
    maxHeight: '78%',
    minHeight: 260,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  invitePanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  invitePanelCopy: { flex: 1 },
  invitePanelTitle: { ...typography.body, fontSize: 18, fontWeight: '800' },
  invitePanelSubtitle: { ...typography.subtitle, fontSize: 12, marginTop: 2 },
  inviteCloseButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.background,
  },
  inviteSearch: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  inviteSearchInput: { flex: 1, minHeight: 42, color: colors.textPrimary, fontSize: 14 },
  inviteLoading: { flex: 1 },
  inviteFriendsList: { flexGrow: 0 },
  inviteFriendRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  inviteFriendAvatar: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  inviteFriendInitial: { color: colors.primary, fontSize: 15, fontWeight: '800' },
  inviteFriendPresence: {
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
  inviteFriendPresenceOnline: { backgroundColor: colors.success },
  inviteFriendCopy: { flex: 1 },
  inviteFriendName: { ...typography.body, fontWeight: '700' },
  inviteFriendStatus: { ...typography.subtitle, fontSize: 11, marginTop: 2 },
  inviteFriendStatusOnline: { color: colors.success },
  inviteActionButton: {
    minWidth: 72,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  inviteActionButtonDone: { backgroundColor: colors.surfaceMuted },
  inviteActionText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  inviteActionTextDone: { color: colors.success },
  inviteEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.sm },
  inviteEmptyText: { ...typography.subtitle, textAlign: 'center', fontSize: 13 },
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
  emptyBlock: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    marginTop: spacing.xs,
  },
  emptyText: { ...typography.subtitle, textAlign: 'center', marginTop: spacing.sm },
  emptyErrorText: { color: colors.danger },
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
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarWrap: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  avatarStatusDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 11,
    height: 11,
    borderRadius: radius.pill,
    backgroundColor: colors.textSecondary,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  avatarStatusDotDone: { backgroundColor: colors.success },
  leaderAvatar: {
    backgroundColor: colors.accent,
  },
  avatarText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  memberName: {
    ...typography.body,
    fontWeight: '600',
    flexShrink: 1,
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  youLabel: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  memberIdentity: {
    flex: 1,
    gap: 4,
  },
  friendshipButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 27,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  friendshipButtonStatic: { backgroundColor: colors.surfaceMuted },
  friendshipButtonText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  friendshipButtonStaticText: { color: colors.textSecondary },
  rolePill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  leaderPill: {
    backgroundColor: colors.primarySoft,
  },
  roleText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  leaderText: {
    color: colors.primary,
  },
  memberStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  memberStatusDone: {
    backgroundColor: '#E9F0E5',
  },
  memberStatusPending: {
    backgroundColor: colors.surfaceMuted,
  },
  memberStatusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  memberStatusTextDone: {
    color: colors.success,
  },
  memberStatusTextPending: {
    color: colors.textSecondary,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    minHeight: 48,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  primaryButtonMap: { backgroundColor: colors.success },
  primaryButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.success,
    borderRadius: radius.sm,
    minHeight: 48,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  secondaryButtonText: {
    color: colors.success,
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  secondaryButtonDisabled: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
  },
  secondaryButtonTextDisabled: {
    color: colors.textSecondary,
  },
  leaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  leaveText: {
    color: colors.danger,
    fontWeight: '600',
    fontSize: 14,
  },
});
