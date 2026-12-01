import React, { useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { deleteMyAccount, getApiErrorMessage } from '../services/api';
import { colors, radius, spacing, typography, shadow } from '../theme/theme';

export default function SettingsScreen({ navigation }) {
  const { user, token, logout } = useAuth();
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const links = [
    { title: 'Bạn bè & lời mời', icon: 'people-outline', screen: 'Friends' },
    { title: 'Lịch sử cuộc hẹn', icon: 'time-outline', screen: 'MeetupHistory' },
    { title: 'Quyền riêng tư', icon: 'shield-checkmark-outline', screen: 'Privacy' },
  ];

  const handleDeleteAccount = async () => {
    if (!deletePassword) {
      setDeleteError('Nhập mật khẩu để xác nhận xóa tài khoản.');
      return;
    }
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteMyAccount(token, { password: deletePassword });
      setDeleteVisible(false);
      setDeletePassword('');
      await logout();
    } catch (error) {
      setDeleteError(getApiErrorMessage(error, 'Không thể xóa tài khoản. Vui lòng thử lại.'));
    } finally {
      setDeleting(false);
    }
  };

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
      <TouchableOpacity
        style={styles.deleteAccountButton}
        onPress={() => { setDeleteError(''); setDeleteVisible(true); }}
        accessibilityRole="button"
      >
        <Text style={styles.deleteAccountText}>Xóa tài khoản và dữ liệu</Text>
      </TouchableOpacity>
      <Modal visible={deleteVisible} transparent animationType="fade" onRequestClose={() => !deleting && setDeleteVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.deleteDialog, shadow]}>
            <View style={styles.deleteIcon}><Ionicons name="trash-outline" size={22} color={colors.danger} /></View>
            <Text style={styles.deleteTitle}>Xóa tài khoản?</Text>
            <Text style={styles.deleteDescription}>
              Tài khoản, vị trí, bình chọn, bạn bè và lời mời sẽ bị xóa. Nhóm còn thành viên sẽ chuyển trưởng nhóm; nhóm chỉ có bạn sẽ bị xóa. Lịch sử của thành viên khác được giữ lại mà không còn tên bạn.
            </Text>
            <Text style={styles.passwordLabel}>Nhập mật khẩu để xác nhận</Text>
            <TextInput
              style={styles.passwordInput}
              value={deletePassword}
              onChangeText={(value) => { setDeletePassword(value); setDeleteError(''); }}
              autoCapitalize="none"
              secureTextEntry
              textContentType="password"
              autoComplete="current-password"
              editable={!deleting}
              placeholder="Mật khẩu hiện tại"
              placeholderTextColor={colors.textSecondary}
            />
            {!!deleteError && <Text style={styles.deleteError}>{deleteError}</Text>}
            <View style={styles.deleteActions}>
              <TouchableOpacity style={styles.cancelDeleteButton} disabled={deleting} onPress={() => setDeleteVisible(false)}>
                <Text style={styles.cancelDeleteText}>Giữ tài khoản</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.confirmDeleteButton} disabled={deleting} onPress={handleDeleteAccount}>
                {deleting ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmDeleteText}>Xóa vĩnh viễn</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  deleteAccountButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: spacing.xs },
  deleteAccountText: { color: colors.danger, fontSize: 12, fontWeight: '700' },
  modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: '#0007' },
  deleteDialog: { width: '100%', maxWidth: 420, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  deleteIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: '#FCE9E3' },
  deleteTitle: { marginTop: spacing.md, color: colors.textPrimary, fontSize: 20, fontWeight: '800' },
  deleteDescription: { marginTop: spacing.xs, color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  passwordLabel: { marginTop: spacing.md, marginBottom: spacing.xs, color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  passwordInput: { minHeight: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, color: colors.textPrimary, backgroundColor: colors.background },
  deleteError: { marginTop: spacing.xs, color: colors.danger, fontSize: 12 },
  deleteActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.lg },
  cancelDeleteButton: { minHeight: 46, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  cancelDeleteText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  confirmDeleteButton: { minWidth: 118, minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.danger },
  confirmDeleteText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
