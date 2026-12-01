import React, { useState } from 'react';
import { Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { colors, radius, shadow, spacing, typography } from '../theme/theme';

export default function GroupInviteShareScreen({ navigation, route }) {
  const { groupId, groupName, inviteCode, groupType } = route.params;
  const [copied, setCopied] = useState(false);
  const inviteMessage = `Tham gia nhóm “${groupName}” trên Điểm Hẹn bằng mã mời ${inviteCode}. Cùng nhau chọn địa điểm nhé!`;

  const copyInviteCode = async () => {
    await Clipboard.setStringAsync(inviteCode);
    setCopied(true);
  };

  const shareInvite = async () => {
    await Share.share({ message: inviteMessage });
  };

  const openGroup = () => navigation.replace('GroupStatus', {
    groupId,
    groupName,
    inviteCode,
    groupType,
  });

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <View style={styles.iconHalo}>
          <View style={styles.iconTile}>
            <Ionicons name="people" size={32} color={colors.primary} />
          </View>
          <View style={styles.sparkle}><Ionicons name="sparkles" size={16} color={colors.accentText} /></View>
        </View>
        <Text style={styles.eyebrow}>NHÓM ĐÃ SẴN SÀNG</Text>
        <Text style={styles.title}>Rủ mọi người nhập hội</Text>
        <Text style={styles.subtitle}>Gửi mã này cho bạn bè để cùng chọn điểm hẹn.</Text>

        <View style={[styles.codeCard, shadow]}>
          <Text style={styles.codeLabel}>MÃ MỜI NHÓM</Text>
          <Text selectable style={styles.code}>{inviteCode}</Text>
          <TouchableOpacity
            style={styles.copyButton}
            onPress={copyInviteCode}
            accessibilityRole="button"
            accessibilityLabel="Sao chép mã mời"
            activeOpacity={0.85}
          >
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={colors.primary} />
            <Text style={styles.copyButtonText}>{copied ? 'Đã sao chép' : 'Sao chép mã'}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.shareButton}
          onPress={shareInvite}
          accessibilityRole="button"
          accessibilityLabel="Chia sẻ lời mời qua ứng dụng khác"
          activeOpacity={0.88}
        >
          <Ionicons name="share-social-outline" size={20} color="#fff" />
          <Text style={styles.shareButtonText}>Chia sẻ lời mời</Text>
        </TouchableOpacity>
        <Text style={styles.shareHint}>Chọn Zalo, Messenger hoặc ứng dụng bạn muốn dùng.</Text>
      </View>

      <TouchableOpacity
        style={styles.continueButton}
        onPress={openGroup}
        accessibilityRole="button"
        activeOpacity={0.85}
      >
        <Text style={styles.continueText}>Tiếp tục vào nhóm</Text>
        <Ionicons name="arrow-forward" size={19} color={colors.primary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: spacing.lg, justifyContent: 'space-between' },
  content: { alignItems: 'center', paddingTop: spacing.xl },
  iconHalo: { width: 104, height: 104, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  iconTile: { width: 70, height: 70, borderRadius: 24, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  sparkle: { position: 'absolute', right: 0, top: 1, width: 30, height: 30, borderRadius: radius.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: spacing.xs },
  title: { ...typography.title, textAlign: 'center', fontSize: 25 },
  subtitle: { ...typography.subtitle, textAlign: 'center', marginTop: spacing.xs, marginBottom: spacing.lg },
  codeCard: { width: '100%', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  codeLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  code: { color: colors.textPrimary, fontSize: 32, fontWeight: '900', letterSpacing: 6, marginVertical: spacing.sm },
  copyButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  copyButtonText: { color: colors.primary, fontWeight: '800' },
  shareButton: { width: '100%', minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.primary, borderRadius: radius.md, marginTop: spacing.md },
  shareButtonText: { color: '#fff', ...typography.button },
  shareHint: { color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginTop: spacing.sm },
  continueButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  continueText: { color: colors.primary, fontWeight: '800', fontSize: 15 },
});
