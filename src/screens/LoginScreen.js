import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getApiErrorMessage,
  login as apiLogin,
  register as apiRegister,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, spacing, radius, typography, shadow } from '../theme/theme';

export default function LoginScreen() {
  const { login } = useAuth();
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!email.trim() || !password.trim() || (isRegisterMode && !name.trim())) {
      Alert.alert('Thiếu thông tin', 'Vui lòng điền đầy đủ.');
      return;
    }
    if (isRegisterMode) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        Alert.alert('Email chưa đúng định dạng', 'Nhập email đầy đủ, ví dụ mssv@truong.edu.vn.');
        return;
      }
      if (password.length < 8) {
        Alert.alert('Mật khẩu quá ngắn', 'Mật khẩu cần có ít nhất 8 ký tự.');
        return;
      }
      if (password.length > 128) {
        Alert.alert('Mật khẩu quá dài', 'Mật khẩu được giới hạn tối đa 128 ký tự.');
        return;
      }
    }

    setLoading(true);
    try {
      const result = isRegisterMode
        ? await apiRegister({ name, email, password })
        : await apiLogin({ email, password });

      await login(result.token, result.user);
    } catch (err) {
      const message = getApiErrorMessage(err, 'Không thể đăng nhập. Vui lòng thử lại.');
      Alert.alert('Lỗi', message);
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (registerMode) => {
    setIsRegisterMode(registerMode);
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardView}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroOrbLarge} />
          <View style={styles.heroOrbSmall} />
          <View style={styles.brandRow}>
            <View style={styles.brandBadge}>
              <Ionicons name="cafe" size={25} color={colors.primary} />
            </View>
            <View>
              <Text style={styles.appName}>Điểm Hẹn</Text>
              <Text style={styles.brandCaption}>GẶP NHAU DỄ HƠN</Text>
            </View>
          </View>
          <Text style={styles.heroTitle}>Mọi cuộc hẹn,{'\n'}bắt đầu từ đây.</Text>
          <Text style={styles.heroSubtitle}>
            Cùng bạn bè tìm một nơi thật thuận tiện để gặp nhau.
          </Text>
          <View style={styles.heroFoot}>
            <View style={styles.heroFootIcon}>
              <Ionicons name="people-outline" size={15} color="#D8EEE6" />
            </View>
            <Text style={styles.heroFootText}>Lên kế hoạch dễ dàng, gặp nhau vui vẻ</Text>
          </View>
        </View>

        <View style={[styles.card, shadow]}>
          <View style={styles.modeSwitch}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: !isRegisterMode }}
              style={[styles.modeButton, !isRegisterMode && styles.modeButtonActive]}
              onPress={() => switchMode(false)}
              activeOpacity={0.8}
            >
              <Text style={[styles.modeButtonText, !isRegisterMode && styles.modeButtonTextActive]}>
                Đăng nhập
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: isRegisterMode }}
              style={[styles.modeButton, isRegisterMode && styles.modeButtonActive]}
              onPress={() => switchMode(true)}
              activeOpacity={0.8}
            >
              <Text style={[styles.modeButtonText, isRegisterMode && styles.modeButtonTextActive]}>
                Đăng ký
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.cardTitle}>
            {isRegisterMode ? 'Tạo tài khoản mới' : 'Chào mừng trở lại'}
          </Text>
          <Text style={styles.cardSubtitle}>
            {isRegisterMode
              ? 'Tham gia để bắt đầu lên lịch cùng nhóm bạn.'
              : 'Đăng nhập để tiếp tục kế hoạch của nhóm bạn.'}
          </Text>

          {isRegisterMode && (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Tên của bạn</Text>
              <View style={styles.inputShell}>
                <Ionicons name="person-outline" size={18} color={colors.textSecondary} />
                <TextInput
                  style={styles.input}
                  placeholder="Nguyễn Văn A"
                  placeholderTextColor={colors.textSecondary}
                  value={name}
                  onChangeText={setName}
                  autoComplete="name"
                  returnKeyType="next"
                />
              </View>
            </View>
          )}

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Email</Text>
            <View style={styles.inputShell}>
              <Ionicons name="mail-outline" size={18} color={colors.textSecondary} />
              <TextInput
                style={styles.input}
                placeholder="ban@email.com"
                placeholderTextColor={colors.textSecondary}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Mật khẩu</Text>
            <View style={styles.inputShell}>
              <Ionicons name="lock-closed-outline" size={18} color={colors.textSecondary} />
              <TextInput
                style={styles.input}
                placeholder="Nhập mật khẩu"
                placeholderTextColor={colors.textSecondary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!passwordVisible}
                maxLength={128}
                autoComplete={isRegisterMode ? 'new-password' : 'password'}
                textContentType={isRegisterMode ? 'newPassword' : 'password'}
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={passwordVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onPress={() => setPasswordVisible((visible) => !visible)}
                hitSlop={8}
              >
                <Ionicons
                  name={passwordVisible ? 'eye-off-outline' : 'eye-outline'}
                  size={19}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>
          </View>
          {isRegisterMode && (
            <Text style={styles.passwordHint}>Dùng tối thiểu 8 ký tự.</Text>
          )}

          <TouchableOpacity
            style={[styles.primaryButton, loading && styles.primaryButtonDisabled]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Text style={styles.primaryButtonText}>
                  {isRegisterMode ? 'Tạo tài khoản' : 'Đăng nhập'}
                </Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </>
            )}
          </TouchableOpacity>

          <View style={styles.securityNote}>
            <Ionicons name="shield-checkmark-outline" size={15} color={colors.success} />
            <Text style={styles.securityNoteText}>Thông tin của bạn được bảo mật an toàn</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardView: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl,
  },
  hero: {
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  heroOrbLarge: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: '#FFFFFF0C',
    top: -105,
    right: -45,
  },
  heroOrbSmall: {
    position: 'absolute',
    width: 94,
    height: 94,
    borderRadius: 47,
    backgroundColor: '#FFFFFF0A',
    bottom: -54,
    right: 37,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  brandBadge: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: {
    color: '#fff',
    fontSize: 18,
    fontFamily: 'BeVietnamPro_700Bold',
  },
  brandCaption: {
    color: '#C6E1D8',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 1,
  },
  heroTitle: {
    color: '#fff',
    fontSize: 25,
    lineHeight: 34,
    fontFamily: 'BeVietnamPro_700Bold',
    marginTop: spacing.lg,
  },
  heroSubtitle: {
    color: '#D5E9E3',
    fontSize: 13,
    lineHeight: 20,
    marginTop: spacing.xs,
    maxWidth: 300,
  },
  heroFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  heroFootIcon: {
    width: 25,
    height: 25,
    borderRadius: radius.pill,
    backgroundColor: '#FFFFFF1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroFootText: {
    color: '#D5E9E3',
    fontSize: 11,
    fontWeight: '600',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    padding: 4,
    marginBottom: spacing.lg,
  },
  modeButton: {
    minHeight: 40,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm - 2,
  },
  modeButtonActive: {
    backgroundColor: colors.surface,
    ...shadow,
  },
  modeButtonText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  modeButtonTextActive: {
    color: colors.primary,
    fontWeight: '800',
  },
  cardTitle: {
    ...typography.title,
    fontSize: 21,
  },
  cardSubtitle: {
    ...typography.subtitle,
    fontSize: 12,
    lineHeight: 18,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  field: {
    marginBottom: spacing.md,
  },
  fieldLabel: {
    ...typography.label,
    marginBottom: spacing.xs,
  },
  inputShell: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14,
    color: colors.textPrimary,
  },
  passwordHint: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: -spacing.sm,
    marginBottom: spacing.sm,
  },
  primaryButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    marginTop: spacing.xs,
  },
  primaryButtonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    ...typography.button,
    color: '#fff',
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.md,
  },
  securityNoteText: {
    color: colors.textSecondary,
    fontSize: 10,
  },
});
