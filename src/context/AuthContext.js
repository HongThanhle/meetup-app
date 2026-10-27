import React, { createContext, useState, useEffect, useContext } from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';
import { loadAuth, saveAuth, clearAuth } from '../services/authStorage';
import { API_BASE_URL } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [socket, setSocket] = useState(null);
  const [loading, setLoading] = useState(true); // đang đọc token đã lưu chưa

  // Khi app mở lên, tự đọc token đã lưu trước đó (nếu có) để không phải đăng nhập lại
  useEffect(() => {
    (async () => {
      const { token: savedToken, user: savedUser } = await loadAuth();
      if (savedToken) {
        setToken(savedToken);
        setUser(savedUser);
      }
      setLoading(false);
    })();
  }, []);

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

  const logout = async () => {
    await clearAuth();
    setToken(null);
    setUser(null);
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
