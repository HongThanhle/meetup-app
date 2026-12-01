import React from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, radius, spacing, typography } from '../theme/theme';

const sections = [
  {
    title: 'Dữ liệu app sử dụng',
    body: 'Điểm Hẹn lưu tên, email và mật khẩu đã được băm để tạo tài khoản; thông tin nhóm, thành viên, lời mời, bình chọn, thông báo và lịch sử cuộc hẹn. Nếu bạn cho phép push, mã token thiết bị được lưu để gửi thông báo. Khi bạn chủ động chia sẻ vị trí, app lưu tọa độ, cách di chuyển và thời điểm cập nhật trong nhóm đó.',
  },
  {
    title: 'Cách sử dụng vị trí',
    body: 'Vị trí chỉ được lấy khi bạn chọn chia sẻ GPS ở màn hình nhóm. Bạn cũng có thể nhập địa chỉ thay thế. Tọa độ được dùng để tính tâm nhóm, tìm địa điểm gần đó và tính thời gian/tuyến đường. Thành viên có thể thấy tên, trạng thái chia sẻ vị trí, bình chọn và ETA của từng người trong nhóm.',
  },
  {
    title: 'Dịch vụ bên ngoài',
    body: 'Địa chỉ và tọa độ cần thiết được gửi tới Geoapify để mã hóa địa chỉ, tìm địa điểm và tính một số tuyến đường. Tuyến ô tô và phương án dự phòng có thể gửi tọa độ đầu/cuối tới OSRM. Bản đồ tải tile từ OpenStreetMap hoặc Esri trong WebView. Khi bật push, mã token và nội dung thông báo được chuyển qua Expo Push Service tới hạ tầng Apple/Google. Các dịch vụ này có thể nhận dữ liệu cần thiết để chuyển kết quả.',
  },
  {
    title: 'Lưu trữ và thời hạn',
    body: 'Dữ liệu được lưu trên máy chủ và cơ sở dữ liệu do nhà vận hành cấu hình. Vị trí và bình chọn gắn với nhóm; rời nhóm sẽ xóa vị trí và bình chọn của bạn trong nhóm đó. Lịch sử địa điểm đã chốt có thể tiếp tục hiển thị cho thành viên khác. Khi xóa tài khoản, thông tin tài khoản, quan hệ bạn bè, hiện diện, lời mời và dữ liệu cá nhân được xóa; dữ liệu cuộc hẹn còn cần cho người khác sẽ bỏ tên và mã tài khoản của bạn.',
  },
  {
    title: 'Quyền kiểm soát',
    body: 'Bạn có thể từ chối quyền GPS và nhập địa chỉ thủ công, rời nhóm hoặc xóa tài khoản trong Cài đặt. Xóa tài khoản yêu cầu xác nhận mật khẩu và không thể hoàn tác.',
  },
];

export default function PrivacyScreen() {
  const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_URL;
  const deletionUrl = privacyUrl?.replace(/privacy\.html\/?$/, 'delete-account.html');
  const openLink = async (url) => {
    if (!url || url.includes('your-domain.example')) return;
    try {
      await Linking.openURL(url);
    } catch (error) {
      Alert.alert('Không mở được liên kết', error.message || 'Vui lòng thử lại.');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Quyền riêng tư tại Điểm Hẹn</Text>
        <Text style={styles.noticeBody}>Bản tóm tắt này mô tả dữ liệu và dịch vụ đang được sử dụng trong ứng dụng.</Text>
      </View>
      {sections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={styles.heading}>{section.title}</Text>
          <Text style={styles.body}>{section.body}</Text>
        </View>
      ))}
      <Text style={styles.footer}>Để gửi yêu cầu xóa tài khoản từ trình duyệt, dùng trang “Yêu cầu xóa tài khoản” được liên kết trong thông tin ứng dụng.</Text>
      {!!privacyUrl && !privacyUrl.includes('your-domain.example') && (
        <>
          <TouchableOpacity style={styles.webLink} onPress={() => openLink(privacyUrl)} accessibilityRole="link">
            <Text style={styles.webLinkText}>Mở chính sách quyền riêng tư trên web</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.webLinkSecondary} onPress={() => openLink(deletionUrl)} accessibilityRole="link">
            <Text style={styles.webLinkSecondaryText}>Gửi yêu cầu xóa tài khoản qua web</Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.lg, gap: spacing.md, backgroundColor: colors.background },
  notice: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primary },
  noticeTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  noticeBody: { marginTop: spacing.xs, color: '#E5F1EC', fontSize: 12, lineHeight: 18 },
  section: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  heading: { ...typography.body, fontSize: 14, fontWeight: '800' },
  body: { marginTop: spacing.xs, color: colors.textSecondary, fontSize: 12, lineHeight: 19 },
  footer: { marginVertical: spacing.sm, color: colors.textSecondary, fontSize: 11, lineHeight: 17 },
  webLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.primary },
  webLinkText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  webLinkSecondary: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  webLinkSecondaryText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
});
