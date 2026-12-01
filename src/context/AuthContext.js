import React, { createContext, useState, useEffect, useContext, useCallback } from 'react';
import { AppState, Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { io } from 'socket.io-client';
import { loadAuth, saveAuth, clearAuth } from '../services/authStorage';
import { API_BASE_URL, pingBackend, registerPushToken, setUnauthorizedHandler, unregisterPushToken } from '../services/api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [socket, setSocket] = useState(null);
  const [registeredPushToken, setRegisteredPushToken] = useState(null);
  const [loading, setLoading] = useState(true); // đang đọc token đã lưu chưa

  // Khi app mở lên, tự đọc token đã lưu trước đó (nếu có) để không phải đăng nhập lại
  useEffect(() => {
    if (!token || !Device.isDevice || !['ios', 'android'].includes(Platform.OS)) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
        if (!projectId) return;
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('default', {
            name: 'Thông báo',
            importance: Notifications.AndroidImportance.DEFAULT,
          });
        }
        let permission = await Notifications.getPermissionsAsync();
        if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
        if (!permission.granted || cancelled) return;
        const result = await Notifications.getExpoPushTokenAsync({ projectId });
        if (cancelled) return;
        await registerPushToken(token, result.data, Platform.OS);
        if (!cancelled) setRegisteredPushToken(result.data);
      } catch (error) {
        console.warn('Push notification registration failed:', error.message);
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    pingBackend().catch((error) => {
      console.warn('Backend ping failed:', error.message);
    });
    (async () => {
      try {
        const { token: savedToken, user: savedUser } = await loadAuth();
        if (savedToken) {
          setToken(savedToken);
          setUser(savedUser);
        }
      } catch (error) {
        console.error('Could not restore saved authentication:', error.message);
        await clearAuth().catch(() => {});
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const logout = useCallback(async () => {
    if (token && registeredPushToken) {
      unregisterPushToken(token, registeredPushToken).catch(() => {});
      setRegisteredPushToken(null);
    }
    try {
      await clearAuth();
    } catch (error) {
      console.error('Could not clear saved authentication:', error.message);
    } finally {
      setToken(null);
      setUser(null);
    }
  }, [token, registeredPushToken]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    if (!token) {
      setSocket(null);
      return undefined;
    }

    const realtimeSocket = io(API_BASE_URL, {
      autoConnect: false,
      auth: { token },
      reconnection: true,
      transports: ['websocket', 'polling'],
    });
    const connectForActiveApp = (state) => {
      if (state === 'active' && !realtimeSocket.connected) {
        realtimeSocket.connect();
      } else if (state !== 'active' && realtimeSocket.connected) {
        realtimeSocket.disconnect();
      }
    };
    const onConnect = () => realtimeSocket.emit('presence:heartbeat');
    const appStateSubscription = AppState.addEventListener('change', connectForActiveApp);
    const heartbeat = setInterval(() => {
      if (realtimeSocket.connected) realtimeSocket.emit('presence:heartbeat');
    }, 25000);

    realtimeSocket.on('connect', onConnect);
    setSocket(realtimeSocket);
    if (AppState.currentState === 'active') realtimeSocket.connect();

    return () => {
      clearInterval(heartbeat);
      appStateSubscription.remove();
      realtimeSocket.off('connect', onConnect);
      realtimeSocket.disconnect();
      setSocket(null);
    };
  }, [token]);

  const login = async (newToken, newUser) => {
    await saveAuth(newToken, newUser);
    setToken(newToken);
    setUser(newUser);
  };

  return (
    <AuthContext.Provider value={{ token, user, socket, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
