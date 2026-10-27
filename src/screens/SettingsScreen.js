import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing, typography, shadow } from '../theme/theme';

export default function SettingsScreen({ navigation }) {
  const { user, logout } = useAuth();
  const links = [
    { title: 'Bạn bè & lời mời', icon: 'people-outline', screen: 'Friends' },
    { title: 'Lịch sử cuộc hẹn', icon: 'time-outline', screen: 'MeetupHistory' },
  ];

  return (
    <View style={styles.container}>
      <View style={[styles.accountCard, shadow]}>
        <View style={styles.avatar}>
          <Ionicons name="person" size={22} color={colors.primary} />
        </View>
        <View style={styles.accountText}>
          <Text style={styles.name}>{user?.name || 'Tài khoản của bạn'}</Text>
          <Text style={styles.email}>{user?.email || ''}</Text>
        </View>
      </View>
      {links.map((link) => (
        <TouchableOpacity
          key={link.screen}
          style={styles.link}
          onPress={() => navigation.navigate(link.screen)}
          accessibilityRole="button"
        >
          <Ionicons name={link.icon} size={20} color={colors.primary} />
          <Text style={styles.linkText}>{link.title}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      ))}
      <TouchableOpacity style={styles.logoutButton} onPress={logout} accessibilityRole="button">
        <Ionicons name="log-out-outline" size={19} color={colors.danger} />
        <Text style={styles.logoutText}>Đăng xuất</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.lg, backgroundColor: colors.background },
  accountCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.lg },
  avatar: { width: 46, height: 46, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, justifyContent: 'center', alignItems: 'center' },
  accountText: { flex: 1 },
  name: { ...typography.body, fontWeight: '800' },
  email: { ...typography.subtitle, fontSize: 12, marginTop: 3 },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  linkText: { ...typography.body, flex: 1 },
  logoutButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.xs, marginTop: spacing.lg, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  logoutText: { color: colors.danger, fontWeight: '700' },
});
