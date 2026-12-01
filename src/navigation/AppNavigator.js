import React, { useEffect } from 'react';
import { Alert, View, ActivityIndicator } from 'react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as Notifications from 'expo-notifications';
import { useAuth } from '../context/AuthContext';
import { getFriends, respondToRoomInvite } from '../services/api';
import { colors } from '../theme/theme';

import LoginScreen from '../screens/LoginScreen';
import MyGroupsScreen from '../screens/MyGroupsScreen';
import GroupCreateJoinScreen from '../screens/GroupCreateJoinScreen';
import GroupInviteShareScreen from '../screens/GroupInviteShareScreen';
import GroupStatusScreen from '../screens/GroupStatusScreen';
import LocationInputScreen from '../screens/LocationInputScreen';
import SuggestionScreen from '../screens/SuggestionScreen';
import FriendsScreen from '../screens/FriendsScreen';
import MeetupHistoryScreen from '../screens/MeetupHistoryScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import SettingsScreen from '../screens/SettingsScreen';
import PrivacyScreen from '../screens/PrivacyScreen';

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef();

// Style header dùng chung cho mọi màn hình có thanh tiêu đề — đồng bộ với theme của ứng dụng
const screenOptions = {
  headerStyle: { backgroundColor: colors.background },
  headerTintColor: colors.primary,
  headerTitleStyle: { fontWeight: '700' },
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.background },
};

function RoomInviteListener() {
  const { token, socket } = useAuth();

  useEffect(() => {
    if (!socket) return undefined;
    const inviteQueue = [];
    const queuedInviteIds = new Set();
    let alertVisible = false;

    const showNextInvite = () => {
      if (alertVisible || inviteQueue.length === 0) return;
      const invite = inviteQueue.shift();
      alertVisible = true;
      const finish = () => {
        alertVisible = false;
        setTimeout(showNextInvite, 250);
      };
      const respond = async (decision) => {
        try {
          const result = await respondToRoomInvite(token, {
            inviteId: invite.inviteId,
            decision,
          });
          if (decision === 'accepted') {
            navigationRef.navigate('GroupStatus', {
              groupId: result.group.groupId,
              groupName: result.group.groupName,
              inviteCode: result.group.inviteCode,
            });
          }
        } catch (error) {
          Alert.alert(
            'Không phản hồi được lời mời',
            error.response?.data?.error || 'Vui lòng thử lại trong danh sách bạn bè.'
          );
        } finally {
          finish();
        }
      };
      Alert.alert(
        'Lời mời vào nhóm',
        `${invite.fromUserName} mời bạn tham gia "${invite.groupName}".`,
        [
          { text: 'Để sau', style: 'cancel', onPress: finish },
          { text: 'Từ chối', style: 'destructive', onPress: () => respond('declined') },
          { text: 'Tham gia', onPress: () => respond('accepted') },
        ],
        { cancelable: false }
      );
    };
    const enqueueInvite = (invite) => {
      if (queuedInviteIds.has(invite.inviteId)) return;
      queuedInviteIds.add(invite.inviteId);
      inviteQueue.push(invite);
      showNextInvite();
    };
    const loadPendingInvites = async () => {
      try {
        const result = await getFriends(token);
        result.pendingInvites.forEach(enqueueInvite);
      } catch (error) {
        console.error('Không thể tải lời mời nhóm đang chờ:', error.message);
      }
    };

    socket.on('room:invite', enqueueInvite);
    socket.on('connect', loadPendingInvites);
    if (socket.connected) loadPendingInvites();
    return () => {
      socket.off('room:invite', enqueueInvite);
      socket.off('connect', loadPendingInvites);
    };
  }, [socket, token]);

  return null;
}

export default function AppNavigator() {
  const { token, loading } = useAuth();

  useEffect(() => {
    if (!token) return undefined;
    const openNotifications = () => {
      if (navigationRef.isReady()) navigationRef.navigate('Notifications');
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(openNotifications);
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) openNotifications();
    }).catch(() => {});
    return () => subscription.remove();
  }, [token]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer ref={navigationRef}>
      {token && <RoomInviteListener />}
      <Stack.Navigator screenOptions={screenOptions}>
        {token === null ? (
          <Stack.Screen
            name="Login"
            component={LoginScreen}
            options={{ headerShown: false }}
          />
        ) : (
          <>
            <Stack.Screen name="MyGroups" component={MyGroupsScreen} options={{ title: 'Nhóm của bạn', headerShown: false }} />
            <Stack.Screen name="Friends" component={FriendsScreen} options={{ title: 'Bạn bè' }} />
            <Stack.Screen name="MeetupHistory" component={MeetupHistoryScreen} options={{ title: 'Lịch sử cuộc hẹn' }} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Thông báo' }} />
            <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Cài đặt' }} />
            <Stack.Screen name="Privacy" component={PrivacyScreen} options={{ title: 'Quyền riêng tư' }} />
            <Stack.Screen name="GroupCreateJoin" component={GroupCreateJoinScreen} options={{ title: 'Tạo / tham gia nhóm' }} />
            <Stack.Screen name="GroupInviteShare" component={GroupInviteShareScreen} options={{ title: 'Mời bạn vào nhóm' }} />
            <Stack.Screen name="GroupStatus" component={GroupStatusScreen} options={{ title: 'Trạng thái nhóm' }} />
            <Stack.Screen name="LocationInput" component={LocationInputScreen} options={{ title: 'Chia sẻ vị trí' }} />
            <Stack.Screen name="Suggestion" component={SuggestionScreen} options={{ title: 'Gợi ý điểm hẹn' }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
