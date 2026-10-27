import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  AppState,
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

const POLL_INTERVAL_MS = 10000;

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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const statusRequestInFlight = useRef(false);

  const fetchStatus = useCallback(async () => {
    if (statusRequestInFlight.current) return;
    statusRequestInFlight.current = true;
    try {
      const result = await getGroupStatus(token, groupId);
      setMembers(result.members);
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
  const allLocationsShared = members.length > 0 && submittedCount === members.length;
  const statusTitle = finalizedPlace
    ? 'Địa điểm đã chốt'
    : allLocationsShared
      ? 'Đã đủ vị trí'
      : submittedCount > 0
        ? 'Đang tập hợp vị trí'
        : 'Bắt đầu cuộc hẹn';
  const statusDescription = finalizedPlace
    ? 'Cả nhóm đã có điểm hẹn. Mở bản đồ để xem địa điểm.'
    : allLocationsShared
      ? 'Mọi người đã chia sẻ vị trí. Cùng xem gợi ý và bình chọn nhé.'
      : submittedCount > 0
        ? `Đã có ${submittedCount}/${members.length} người chia sẻ vị trí.`
        : 'Mời mọi người vào nhóm rồi chia sẻ vị trí để tìm điểm hẹn.';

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
                <View style={styles.overviewIcon}>
                  <Ionicons
                    name={finalizedPlace ? 'checkmark' : 'people'}
                    size={20}
                    color={colors.primary}
                  />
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
              )}
            </View>

            <View style={[styles.progressBlock, shadow]}>
              <View style={styles.progressHeader}>
                <View style={styles.progressCopy}>
                  <Text style={styles.progressLabel}>Tiến độ chia sẻ vị trí</Text>
                  <Text style={styles.progressHint}>
                    {allLocationsShared ? 'Đã sẵn sàng tìm điểm hẹn' : 'Cập nhật tự động'}
                  </Text>
                </View>
                <Text style={styles.progressCount}>{submittedCount}/{members.length}</Text>
              </View>
              <View
                style={styles.progressTrack}
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: Math.max(members.length, 1), now: submittedCount }}
              >
                <View style={[styles.progressFill, { width: `${progressRatio * 100}%` }]} />
              </View>
            </View>

            {error && members.length > 0 && (
              <View style={styles.warningBanner}>
                <Ionicons name="cloud-offline-outline" size={16} color={colors.danger} />
                <Text style={styles.warningText}>{error} Đang hiển thị dữ liệu gần nhất.</Text>
              </View>
            )}

            {finalizedPlace && (
              <View style={[styles.finalizedCard, shadow]}>
                <View style={styles.finalizedHeading}>
                  <View style={styles.finalizedIcon}>
                    <Ionicons name="checkmark" size={20} color="#fff" />
                  </View>
                  <View style={styles.finalizedDetails}>
                    <Text style={styles.finalizedLabel}>ĐIỂM HẸN ĐÃ CHỐT</Text>
                    <Text style={styles.finalizedName}>{finalizedPlace.name}</Text>
                  </View>
                  <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                </View>
                {finalizedPlace.address ? (
                  <Text style={styles.finalizedAddress} numberOfLines={2}>{finalizedPlace.address}</Text>
                ) : null}
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Mở địa điểm đã chốt trên bản đồ"
                  style={styles.finalizedMapButton}
                  onPress={openFinalizedPlace}
                  activeOpacity={0.85}
                >
                  <Ionicons name="map-outline" size={18} color={colors.primary} />
                  <Text style={styles.finalizedMapButtonText}>Mở địa điểm trên bản đồ</Text>
                  <Ionicons name="arrow-forward" size={16} color={colors.primary} />
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.memberHeading}>
              <View style={styles.memberHeadingCopy}>
                <Text style={styles.memberHeadingTitle}>Thành viên nhóm</Text>
                <Text style={styles.memberHeadingHint}>Theo dõi ai đã chia sẻ vị trí</Text>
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
            <View style={[styles.avatar, item.isLeader && styles.leaderAvatar]}>
              <Text style={styles.avatarText}>{initials(item.name)}</Text>
            </View>
            <View style={styles.memberIdentity}>
              <View style={styles.memberNameRow}>
                <Text style={styles.memberName} numberOfLines={1}>{item.name}</Text>
                {item.userId === String(user?.id || user?._id) && (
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
          style={styles.primaryButton}
          onPress={() => navigation.navigate('LocationInput', { groupId })}
          activeOpacity={0.85}
        >
          <Ionicons name="navigate" size={18} color="#fff" />
          <Text style={styles.primaryButtonText} numberOfLines={1}>Chia sẻ vị trí</Text>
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
    padding: spacing.md,
    marginTop: spacing.xs,
  },
  overviewTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  overviewIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF24',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: '#F2C078',
  },
  statusDotDone: {
    backgroundColor: '#BCE3C7',
  },
  statusBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    fontSize: 24,
    fontFamily: 'BeVietnamPro_700Bold',
    color: '#fff',
    textAlign: 'left',
    marginTop: spacing.md,
  },
  overviewDescription: {
    color: '#D5E9E3',
    fontSize: 13,
    lineHeight: 19,
    marginTop: spacing.xs,
  },
  inviteCodeBlock: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#FFFFFF33',
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  codeLabel: {
    color: '#D5E9E3',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  codeValue: {
    fontSize: 22,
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
  copyInviteButtonText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
  },
  finalizedCard: {
    backgroundColor: '#E9F3EC',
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
    minHeight: 24,
    paddingHorizontal: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  friendshipButtonStatic: { backgroundColor: colors.surfaceMuted },
  friendshipButtonText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  friendshipButtonStaticText: { color: colors.textSecondary },
  rolePill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  leaderPill: {
    backgroundColor: '#E7EFEB',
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