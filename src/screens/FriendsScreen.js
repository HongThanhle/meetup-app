import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  acceptFriendRequest,
  getFriends,
  getMyGroups,
  inviteFriendToGroup,
  removeFriendship,
  respondToRoomInvite,
  sendFriendRequest,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing, typography } from '../theme/theme';

function errorMessage(error) {
  return error.response?.data?.error || 'Đã có lỗi xảy ra. Vui lòng thử lại.';
}

export default function FriendsScreen({ navigation }) {
  const { token, socket } = useAuth();
  const [email, setEmail] = useState('');
  const [friendsData, setFriendsData] = useState({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    pendingInvites: [],
  });
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [friendResult, groupResult] = await Promise.all([getFriends(token), getMyGroups(token)]);
      setFriendsData(friendResult);
      const nextGroups = groupResult.groups || [];
      setGroups(nextGroups);
      setSelectedGroupId((currentId) => (
        nextGroups.some((group) => group.groupId === currentId)
          ? currentId
          : nextGroups[0]?.groupId || null
      ));
    } catch (error) {
      Alert.alert('Không tải được dữ liệu', errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    loadData();
  }, [loadData]));

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => loadData();
    const onPresenceUpdate = (update) => {
      setFriendsData((current) => ({
        ...current,
        friends: current.friends.map((friend) => (
          friend.userId === update.userId
            ? { ...friend, status: update.status, lastSeenAt: update.lastSeenAt }
            : friend
        )),
      }));
    };
    const onPresenceSnapshot = (snapshot) => {
      const onlineIds = new Set(snapshot.map((presence) => presence.userId));
      setFriendsData((current) => ({
        ...current,
        friends: current.friends.map((friend) => ({
          ...friend,
          status: onlineIds.has(friend.userId) ? 'online' : 'offline',
        })),
      }));
    };
    socket.on('friend:request', refresh);
    socket.on('friend:accepted', refresh);
    socket.on('friend:removed', refresh);
    socket.on('room:invite', refresh);
    socket.on('room:invite_updated', refresh);
    socket.on('presence:update', onPresenceUpdate);
    socket.on('presence:snapshot', onPresenceSnapshot);
    return () => {
      socket.off('friend:request', refresh);
      socket.off('friend:accepted', refresh);
      socket.off('friend:removed', refresh);
      socket.off('room:invite', refresh);
      socket.off('room:invite_updated', refresh);
      socket.off('presence:update', onPresenceUpdate);
      socket.off('presence:snapshot', onPresenceSnapshot);
    };
  }, [socket, loadData]);

  const onSendRequest = async () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      Alert.alert('Thiếu email', 'Nhập email tài khoản bạn muốn kết bạn.');
      return;
    }
    setSending(true);
    try {
      const result = await sendFriendRequest(token, normalizedEmail);
      setEmail('');
      Alert.alert('Đã gửi lời mời', result.message);
      await loadData();
    } catch (error) {
      Alert.alert('Không gửi được lời mời', errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const onAcceptFriend = async (friendshipId) => {
    try {
      await acceptFriendRequest(token, friendshipId);
      await loadData();
    } catch (error) {
      Alert.alert('Không chấp nhận được', errorMessage(error));
    }
  };

  const onRemoveFriend = (friendshipId, title) => {
    const message = title === 'Xóa bạn bè'
      ? 'Bạn có chắc muốn xóa người này khỏi danh sách bạn bè không?'
      : 'Bạn có chắc muốn tiếp tục không?';
    Alert.alert(title, message, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeFriendship(token, friendshipId);
            await loadData();
          } catch (error) {
            Alert.alert('Không cập nhật được', errorMessage(error));
          }
        },
      },
    ]);
  };

  const onInviteFriend = async (friend) => {
    if (!selectedGroupId) {
      Alert.alert('Chưa có nhóm', 'Tạo hoặc tham gia một nhóm trước khi mời bạn bè.');
      return;
    }
    try {
      const result = await inviteFriendToGroup(token, {
        groupId: selectedGroupId,
        toUserId: friend.userId,
      });
      Alert.alert('Đã gửi lời mời', result.message);
    } catch (error) {
      Alert.alert('Không mời được', errorMessage(error));
    }
  };

  const onRespondToInvite = async (invite, decision) => {
    try {
      const result = await respondToRoomInvite(token, { inviteId: invite.inviteId, decision });
      await loadData();
      if (decision === 'accepted') {
        navigation.navigate('GroupStatus', {
          groupId: result.group.groupId,
          groupName: result.group.groupName,
          inviteCode: result.group.inviteCode,
        });
      }
    } catch (error) {
      Alert.alert('Không phản hồi được', errorMessage(error));
      await loadData();
    }
  };

  if (loading) {
    return <ActivityIndicator style={styles.loader} size="large" color={colors.primary} />;
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>Kết nối với bạn bè và mời họ vào nhóm hẹn gặp.</Text>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Thêm bạn bằng email</Text>
        <View style={styles.addRow}>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="email@example.com"
            placeholderTextColor={colors.textSecondary}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={254}
          />
          <TouchableOpacity style={styles.addButton} onPress={onSendRequest} disabled={sending}>
            {sending
              ? <ActivityIndicator color="#fff" />
              : <Ionicons name="person-add" size={19} color="#fff" />}
          </TouchableOpacity>
        </View>
      </View>

      {friendsData.incomingRequests.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Lời mời kết bạn ({friendsData.incomingRequests.length})</Text>
          {friendsData.incomingRequests.map((request) => (
            <View key={request.friendshipId} style={styles.personRow}>
              <View style={styles.personCopy}>
                <Text style={styles.personName}>{request.name}</Text>
                <Text style={styles.personMeta}>Muốn kết bạn với bạn</Text>
              </View>
              <TouchableOpacity
                style={styles.smallPrimaryButton}
                onPress={() => onAcceptFriend(request.friendshipId)}
              >
                <Text style={styles.smallPrimaryText}>Chấp nhận</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconButton}
                onPress={() => onRemoveFriend(request.friendshipId, 'Từ chối lời mời')}
              >
                <Ionicons name="close" size={20} color={colors.danger} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {friendsData.outgoingRequests.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Đang chờ phản hồi</Text>
          {friendsData.outgoingRequests.map((request) => (
            <View key={request.friendshipId} style={styles.personRow}>
              <View style={styles.personCopy}>
                <Text style={styles.personName}>{request.name}</Text>
                <Text style={styles.personMeta}>Đã gửi lời mời kết bạn</Text>
              </View>
              <TouchableOpacity
                style={styles.iconButton}
                onPress={() => onRemoveFriend(request.friendshipId, 'Hủy lời mời')}
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {friendsData.pendingInvites.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Lời mời vào nhóm ({friendsData.pendingInvites.length})</Text>
          {friendsData.pendingInvites.map((invite) => (
            <View key={invite.inviteId} style={styles.personRow}>
              <View style={styles.personCopy}>
                <Text style={styles.personName}>{invite.groupName}</Text>
                <Text style={styles.personMeta}>Từ {invite.fromUserName}</Text>
              </View>
              <TouchableOpacity
                style={styles.smallPrimaryButton}
                onPress={() => onRespondToInvite(invite, 'accepted')}
              >
                <Text style={styles.smallPrimaryText}>Vào nhóm</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconButton}
                onPress={() => onRespondToInvite(invite, 'declined')}
              >
                <Ionicons name="close" size={20} color={colors.danger} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Bạn bè ({friendsData.friends.length})</Text>
        {groups.length > 0 ? (
          <>
            <Text style={styles.groupPickerHint}>Chọn nhóm để gửi lời mời:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.groupPicker}>
              {groups.map((group) => (
                <TouchableOpacity
                  key={group.groupId}
                  style={[
                    styles.groupChip,
                    selectedGroupId === group.groupId && styles.groupChipSelected,
                  ]}
                  onPress={() => setSelectedGroupId(group.groupId)}
                >
                  <Text
                    style={[
                      styles.groupChipText,
                      selectedGroupId === group.groupId && styles.groupChipTextSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {group.groupName}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        ) : (
          <TouchableOpacity onPress={() => navigation.navigate('GroupCreateJoin')}>
            <Text style={styles.emptyHint}>Bạn cần có nhóm để mời bạn bè. Tạo hoặc tham gia nhóm.</Text>
          </TouchableOpacity>
        )}
        {friendsData.friends.length === 0 ? (
          <Text style={styles.emptyHint}>Chưa có bạn bè. Gửi lời mời bằng email để bắt đầu.</Text>
        ) : friendsData.friends.map((friend) => (
          <View key={friend.userId} style={styles.personRow}>
            <View style={styles.presenceDotWrap}>
              <View style={[styles.presenceDot, friend.status === 'online' && styles.presenceOnline]} />
            </View>
            <View style={styles.personCopy}>
              <Text style={styles.personName}>{friend.name}</Text>
              <Text style={[styles.personMeta, friend.status === 'online' && styles.onlineText]}>
                {friend.status === 'online' ? 'Đang online' : 'Offline'}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.smallPrimaryButton, !selectedGroupId && styles.disabledButton]}
              onPress={() => onInviteFriend(friend)}
              disabled={!selectedGroupId}
            >
              <Text style={styles.smallPrimaryText}>Mời vào nhóm</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={() => onRemoveFriend(friend.friendshipId, 'Xóa bạn bè')}
              accessibilityRole="button"
              accessibilityLabel={`Xóa ${friend.name} khỏi danh sách bạn bè`}
            >
              <Ionicons name="person-remove-outline" size={19} color={colors.danger} />
            </TouchableOpacity>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loader: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.md, paddingBottom: spacing.xl },
  intro: { ...typography.subtitle, marginBottom: spacing.md },
  card: {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  section: { marginTop: spacing.lg },
  sectionTitle: { ...typography.body, fontWeight: '700', marginBottom: spacing.sm },
  addRow: { flexDirection: 'row', gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  addButton: {
    width: 48,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  personRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    marginTop: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  personCopy: { flex: 1 },
  personName: { ...typography.body, fontWeight: '700' },
  personMeta: { ...typography.subtitle, fontSize: 12, marginTop: 2 },
  onlineText: { color: colors.success },
  smallPrimaryButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  smallPrimaryText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  iconButton: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  presenceDotWrap: { width: 14, alignItems: 'center' },
  presenceDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.textSecondary },
  presenceOnline: { backgroundColor: colors.success },
  groupPickerHint: { ...typography.subtitle, fontSize: 12, marginBottom: spacing.xs },
  groupPicker: { gap: spacing.xs, paddingBottom: spacing.sm },
  groupChip: {
    maxWidth: 190,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  groupChipSelected: { borderColor: colors.primary, backgroundColor: colors.surfaceMuted },
  groupChipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  groupChipTextSelected: { color: colors.primary },
  disabledButton: { opacity: 0.5 },
  emptyHint: { ...typography.subtitle, fontSize: 13, paddingVertical: spacing.sm },
});
