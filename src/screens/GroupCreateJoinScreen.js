import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createGroup, getApiErrorMessage, joinGroup } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors, spacing, radius, typography, shadow } from '../theme/theme';

const GROUP_TYPE_LABELS = {
  coffee: 'Cà phê',
  food: 'Ăn uống',
  movie: 'Xem phim',
  other: 'Buổi hẹn',
};

function buildSuggestedGroupName(groupType) {
  const typeLabel = GROUP_TYPE_LABELS[groupType] || GROUP_TYPE_LABELS.other;
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${typeLabel} ${day}/${month}`;
}

function normalizeGroupName(value) {
  return value.trim().replace(/\s+/g, ' ').slice(0, 50);
}

function startOfDay(date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function getNextSunday() {
  const date = startOfDay(new Date());
  date.setDate(date.getDate() + ((7 - date.getDay()) % 7 || 7));
  return date;
}

function formatDateWithWeekday(date) {
  const weekdays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${weekdays[date.getDay()]} ${day}/${month}`;
}

function buildScheduledAt(date, time) {
  if (!date || !time) return null;
  const result = new Date(date);
  const [hours, minutes] = time.split(':').map(Number);
  result.setHours(hours, minutes, 0, 0);
  return result.toISOString();
}

function getDefaultTimeForToday() {
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const nextQuarterHour = Math.min(Math.ceil((currentMinutes + 30) / 15) * 15, 23 * 60 + 59);
  return `${String(Math.floor(nextQuarterHour / 60)).padStart(2, '0')}:${String(nextQuarterHour % 60).padStart(2, '0')}`;
}

function getCalendarDays(month) {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const leadingEmptyDays = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return [
    ...Array(leadingEmptyDays).fill(null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
}

function isSameDay(first, second) {
  return Boolean(first && second)
    && first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate();
}

function AnimatedMeetupTypeCard({ type, selected, reduceMotion, onPress }) {
  const pressScale = useRef(new Animated.Value(1)).current;
  const selectionScale = useRef(new Animated.Value(selected ? 1 : 0.98)).current;
  const checkProgress = useRef(new Animated.Value(selected ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      selectionScale.setValue(selected ? 1 : 0.98);
      checkProgress.setValue(selected ? 1 : 0);
      return undefined;
    }
    const animation = Animated.parallel([
      Animated.spring(selectionScale, {
        toValue: selected ? 1 : 0.98,
        stiffness: 360,
        damping: 24,
        mass: 0.7,
        useNativeDriver: true,
      }),
      Animated.spring(checkProgress, {
        toValue: selected ? 1 : 0,
        stiffness: 420,
        damping: 19,
        mass: 0.6,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [checkProgress, reduceMotion, selected, selectionScale]);

  const animatePress = (toValue) => {
    if (reduceMotion) return;
    Animated.spring(pressScale, {
      toValue,
      stiffness: 420,
      damping: 28,
      mass: 0.6,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={[{ width: '48%' }, { transform: [{ scale: selectionScale }] }]}>
      <Animated.View style={[{ width: '100%' }, { transform: [{ scale: pressScale }] }]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ selected }}
          accessibilityLabel={`${type.label}${selected ? ', đã chọn' : ''}`}
          style={[styles.typeOption, { backgroundColor: type.backgroundColor }, selected && styles.typeOptionSelected]}
          onPress={onPress}
          onPressIn={() => animatePress(0.97)}
          onPressOut={() => animatePress(1)}
          activeOpacity={1}
        >
          <View style={styles.typeOptionTop}>
            <Ionicons name={type.icon} size={25} color={selected ? colors.primary : type.iconColor} />
            <Animated.View
              style={[
                styles.typeCheck,
                !selected && styles.typeCheckEmpty,
                { opacity: checkProgress, transform: [{ scale: checkProgress.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }) }] },
              ]}
            >
              <Ionicons name="checkmark" size={13} color="#fff" />
            </Animated.View>
          </View>
          <Text style={[styles.typeOptionText, selected && styles.typeOptionTextSelected]}>{type.label}</Text>
        </TouchableOpacity>
      </Animated.View>
    </Animated.View>
  );
}

export default function GroupCreateJoinScreen({ navigation }) {
  const { token } = useAuth();
  const [mode, setMode] = useState('create');
  const [groupType, setGroupType] = useState('coffee');
  const [groupName, setGroupName] = useState('');
  const [dateChoice, setDateChoice] = useState(null);
  const [scheduledDate, setScheduledDate] = useState(null);
  const [scheduleTime, setScheduleTime] = useState('15:00');
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [timePickerVisible, setTimePickerVisible] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => startOfDay(new Date()));
  const [customTimeDigits, setCustomTimeDigits] = useState('');
  const [customTimeError, setCustomTimeError] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [createError, setCreateError] = useState('');
  const [reduceMotion, setReduceMotion] = useState(false);
  const scrollRef = useRef(null);
  const datePickerProgress = useRef(new Animated.Value(0)).current;
  const timePickerProgress = useRef(new Animated.Value(0)).current;
  const creatingRef = useRef(false);
  const createRequestIdRef = useRef(`group-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const today = startOfDay(new Date());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextSunday = getNextSunday();
  const calendarDays = getCalendarDays(calendarMonth);
  const suggestedName = scheduledDate
    ? `${GROUP_TYPE_LABELS[groupType] || GROUP_TYPE_LABELS.other} ${formatDateWithWeekday(scheduledDate)}`
    : buildSuggestedGroupName(groupType);
  const previewName = groupName.trim() || suggestedName;
  const datePickerMotion = {
    opacity: datePickerProgress,
    transform: [
      { translateY: datePickerProgress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
      { scale: datePickerProgress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
    ],
  };
  const timePickerMotion = {
    opacity: timePickerProgress,
    transform: [
      { translateY: timePickerProgress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
      { scale: timePickerProgress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
    ],
  };

  const selectDateChoice = (choice, date) => {
    if (dateChoice === choice && choice !== 'custom') {
      setDateChoice(null);
      setScheduledDate(null);
      return;
    }
    setDateChoice(choice);
    setScheduledDate(date);
    if (choice === 'today') setScheduleTime(getDefaultTimeForToday());
  };

  const openDatePicker = () => {
    const initialMonth = scheduledDate || new Date();
    setCalendarMonth(new Date(initialMonth.getFullYear(), initialMonth.getMonth(), 1));
    setDatePickerVisible(true);
  };

  const saveCustomTime = () => {
    if (!/^\d{4}$/.test(customTimeDigits)) {
      setCustomTimeError('Nhập 4 chữ số, ví dụ 1430 là 14:30.');
      return;
    }
    const hours = Number(customTimeDigits.slice(0, 2));
    const minutes = Number(customTimeDigits.slice(2));
    if (hours > 23 || minutes > 59) {
      setCustomTimeError('Giờ hợp lệ từ 00:00 đến 23:59.');
      return;
    }
    setScheduleTime(`${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`);
    setTimePickerVisible(false);
    Keyboard.dismiss();
  };
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    const motionSubscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
    return () => {
      mounted = false;
      motionSubscription.remove();
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!datePickerVisible) return undefined;
    if (reduceMotion) {
      datePickerProgress.setValue(1);
      return undefined;
    }
    datePickerProgress.setValue(0);
    const animation = Animated.spring(datePickerProgress, {
      toValue: 1,
      stiffness: 280,
      damping: 25,
      mass: 0.8,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [datePickerProgress, datePickerVisible, reduceMotion]);

  useEffect(() => {
    if (!timePickerVisible) return undefined;
    if (reduceMotion) {
      timePickerProgress.setValue(1);
      return undefined;
    }
    timePickerProgress.setValue(0);
    const animation = Animated.spring(timePickerProgress, {
      toValue: 1,
      stiffness: 280,
      damping: 25,
      mass: 0.8,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduceMotion, timePickerProgress, timePickerVisible]);

  const handleCreate = async () => {
    if (creatingRef.current) return;
    const resolvedGroupName = normalizeGroupName(groupName) || suggestedName;
    const scheduledAt = buildScheduledAt(scheduledDate, scheduleTime);
    if (scheduledAt && new Date(scheduledAt) <= new Date()) {
      Alert.alert('Chọn giờ hẹn khác', 'Giờ đã qua rồi. Hãy chọn giờ khác hoặc đổi ngày hẹn.');
      return;
    }
    creatingRef.current = true;
    setLoading(true);
    setCreateError('');
    try {
      const result = await createGroup(token, {
        groupName: resolvedGroupName,
        groupType,
        scheduledAt,
        requestId: createRequestIdRef.current,
      });
      navigation.replace('GroupInviteShare', {
        groupId: result.groupId,
        groupName: result.groupName,
        inviteCode: result.inviteCode,
        groupType: result.groupType || groupType,
        scheduledAt: result.scheduledAt ?? scheduledAt,
      });
    } catch (err) {
      const timedOut = err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT';
      setCreateError(timedOut
        ? 'Máy chủ đang khởi động lâu hơn dự kiến. Nhóm có thể đã được tạo; thử lại sẽ kiểm tra cùng yêu cầu.'
        : getApiErrorMessage(err, 'Không tạo được nhóm. Hãy thử lại.'));
    } finally {
      creatingRef.current = false;
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (!inviteCodeInput.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập mã mời.');
      return;
    }
    setLoading(true);
    try {
      const result = await joinGroup(token, { inviteCode: inviteCodeInput.trim().toUpperCase() });
      navigation.replace('GroupStatus', {
        groupId: result.groupId,
        groupName: result.groupName,
      });
    } catch (err) {
      Alert.alert('Không tham gia được nhóm', getApiErrorMessage(err, 'Mã mời không chính xác hoặc đã hết hạn.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
      <View style={styles.modeSwitch}>
        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'create' }}
          style={[styles.modeOption, mode === 'create' && styles.modeOptionSelected]}
          onPress={() => setMode('create')}
          activeOpacity={0.85}
        >
          <Ionicons name="add-circle-outline" size={18} color={mode === 'create' ? '#fff' : colors.textSecondary} />
          <Text style={[styles.modeText, mode === 'create' && styles.modeTextSelected]}>Tạo nhóm</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'join' }}
          style={[styles.modeOption, mode === 'join' && styles.modeOptionSelected]}
          onPress={() => setMode('join')}
          activeOpacity={0.85}
        >
          <Ionicons name="key-outline" size={18} color={mode === 'join' ? '#fff' : colors.textSecondary} />
          <Text style={[styles.modeText, mode === 'join' && styles.modeTextSelected]}>Nhập mã mời</Text>
        </TouchableOpacity>
      </View>

      {mode === 'create' ? (
        <View style={[styles.formCard, shadow]}>
          <Text style={styles.fieldLabel}>Loại cuộc hẹn</Text>
          <View style={styles.typeOptions}>
            {[
              { id: 'coffee', label: 'Cà phê', icon: 'cafe-outline', backgroundColor: colors.sunshineSoft, iconColor: '#A16207' },
              { id: 'food', label: 'Ăn uống', icon: 'restaurant-outline', backgroundColor: colors.accentSoft, iconColor: colors.accentText },
              { id: 'movie', label: 'Xem phim', icon: 'film-outline', backgroundColor: '#F0EBF8', iconColor: '#7359A5' },
              { id: 'other', label: 'Khác', icon: 'sparkles-outline', backgroundColor: colors.skySoft, iconColor: '#5376A3' },
            ].map((type) => (
              <AnimatedMeetupTypeCard
                key={type.id}
                type={type}
                selected={groupType === type.id}
                reduceMotion={reduceMotion}
                onPress={() => setGroupType(type.id)}
              />
            ))}
          </View>
          <Text style={styles.fieldLabel}>Tên nhóm <Text style={styles.optionalLabel}>· không bắt buộc</Text></Text>
          <View style={styles.inputShell}>
            <Ionicons name="create-outline" size={18} color={colors.textSecondary} />
            <TextInput
              style={styles.input}
              placeholder="Tên riêng cho buổi hẹn (không bắt buộc)"
              placeholderTextColor={colors.textSecondary}
              value={groupName}
              onChangeText={(value) => setGroupName(value.slice(0, 50))}
              maxLength={50}
              returnKeyType="done"
              onSubmitEditing={handleCreate}
            />
          </View>
          <View style={styles.namePreview}>
            <Ionicons name="sparkles-outline" size={14} color={colors.primary} />
            <Text style={styles.namePreviewText} numberOfLines={1}>
              Tên nhóm sẽ là: <Text style={styles.namePreviewValue}>{previewName}</Text>
            </Text>
          </View>
          <View style={styles.scheduleHeading}>
            <Text style={styles.fieldLabel}>Ngày hẹn</Text>
            <Text style={styles.optionalLabel}>Không bắt buộc</Text>
          </View>
          <View style={styles.dateOptions}>
            {[
              { id: 'today', label: 'Hôm nay', date: today },
              { id: 'tomorrow', label: 'Ngày mai', date: tomorrow },
              { id: 'sunday', label: formatDateWithWeekday(nextSunday), date: nextSunday },
            ].map((option) => (
              <TouchableOpacity
                key={option.id}
                accessibilityRole="button"
                accessibilityState={{ selected: dateChoice === option.id }}
                style={[styles.dateOption, dateChoice === option.id && styles.dateOptionSelected]}
                onPress={() => selectDateChoice(option.id, option.date)}
                activeOpacity={0.82}
              >
                <Text style={[styles.dateOptionText, dateChoice === option.id && styles.dateOptionTextSelected]} numberOfLines={1}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: dateChoice === 'custom' }}
              style={[styles.dateOption, dateChoice === 'custom' && styles.dateOptionSelected]}
              onPress={openDatePicker}
              activeOpacity={0.82}
            >
              <Ionicons name="calendar-outline" size={13} color={dateChoice === 'custom' ? colors.primary : colors.textSecondary} />
              <Text style={[styles.dateOptionText, dateChoice === 'custom' && styles.dateOptionTextSelected]} numberOfLines={1}>
                {dateChoice === 'custom' && scheduledDate ? formatDateWithWeekday(scheduledDate) : 'Chọn khác'}
              </Text>
            </TouchableOpacity>
          </View>
            <View style={styles.timeRow}>
              <View style={styles.timeLabelWrap}>
                <Ionicons name="time-outline" size={15} color={colors.textSecondary} />
                <Text style={styles.timeLabel}>Giờ hẹn</Text>
              </View>
              {scheduledDate ? <TouchableOpacity
                style={styles.timeValueButton}
                onPress={() => {
                  setCustomTimeDigits(scheduleTime.replace(':', ''));
                  setCustomTimeError('');
                  setTimePickerVisible(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Chọn giờ hẹn, hiện tại ${scheduleTime}`}
              >
                <Text style={styles.timeValueText}>{scheduleTime}</Text>
                <Ionicons name="pencil-outline" size={13} color={colors.primary} />
              </TouchableOpacity> : <Text style={styles.timeUnavailable}>Chọn ngày để đặt giờ</Text>}
            </View>

          <View style={styles.inviteHint}>
            <Ionicons name="people-outline" size={15} color={colors.primary} />
            <Text style={styles.inviteHintText}>Tạo xong bạn sẽ nhận mã mời để gửi bạn bè.</Text>
          </View>
          {!!createError && (
            <View style={styles.createErrorBox}>
              <Text style={styles.createErrorText}>{createError}</Text>
            </View>
          )}
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={handleCreate}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <View style={styles.loadingButtonContent}>
                <ActivityIndicator color="#fff" />
                <Text style={styles.primaryButtonText}>Đang tạo nhóm…</Text>
              </View>
            ) : (
              <>
                <Text style={styles.primaryButtonText}>{createError ? 'Thử lại' : 'Tạo nhóm'}</Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={[styles.formCard, shadow]}>
          <View style={styles.formHeading}>
            <View style={[styles.formIcon, styles.joinIcon]}>
              <Ionicons name="person-add-outline" size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.formTitle}>Tham gia nhóm</Text>
              <Text style={styles.formSubtitle}>Nhập mã mời bạn nhận được</Text>
            </View>
          </View>
          <Text style={styles.fieldLabel}>Mã mời</Text>
          <View style={styles.inputShell}>
            <Ionicons name="key-outline" size={18} color={colors.textSecondary} />
            <TextInput
              style={[styles.input, styles.codeInput]}
              placeholder="ABC123"
              placeholderTextColor={colors.textSecondary}
              value={inviteCodeInput}
              onChangeText={setInviteCodeInput}
              autoCapitalize="characters"
              maxLength={6}
              returnKeyType="done"
              onSubmitEditing={handleJoin}
            />
          </View>
          <View style={styles.helperRow}>
            <Ionicons name="information-circle-outline" size={14} color={colors.primary} />
            <Text style={styles.helperText}>Mã mời có 6 ký tự, nhập chữ in hoa hoặc số.</Text>
          </View>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={handleJoin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Text style={styles.primaryButtonText}>Tham gia nhóm</Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      </ScrollView>
      <Modal
        visible={datePickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDatePickerVisible(false)}
      >
        <View style={styles.pickerBackdrop}>
          <Animated.View style={[styles.datePickerCard, shadow, datePickerMotion]}>
            <View style={styles.calendarHeader}>
              <TouchableOpacity
                style={styles.calendarArrow}
                disabled={calendarMonth.getFullYear() === today.getFullYear() && calendarMonth.getMonth() <= today.getMonth()}
                onPress={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}
                accessibilityLabel="Tháng trước"
              >
                <Ionicons name="chevron-back" size={20} color={colors.primary} />
              </TouchableOpacity>
              <Text style={styles.calendarMonthTitle}>
                {calendarMonth.toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' })}
              </Text>
              <TouchableOpacity
                style={styles.calendarArrow}
                onPress={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}
                accessibilityLabel="Tháng sau"
              >
                <Ionicons name="chevron-forward" size={20} color={colors.primary} />
              </TouchableOpacity>
            </View>
            <View style={styles.calendarGrid}>
              {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => (
                <View key={day} style={styles.calendarCell}>
                  <Text style={styles.calendarWeekday}>{day}</Text>
                </View>
              ))}
              {calendarDays.map((day, index) => {
                if (day === null) return <View key={`empty-${index}`} style={styles.calendarCell} />;
                const date = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day);
                const disabled = startOfDay(date) < today;
                const selected = isSameDay(date, scheduledDate);
                return (
                  <View key={`${calendarMonth.getFullYear()}-${calendarMonth.getMonth()}-${day}`} style={styles.calendarCell}>
                    <TouchableOpacity
                      disabled={disabled}
                      style={[styles.calendarDay, selected && styles.calendarDaySelected, disabled && styles.calendarDayDisabled]}
                      onPress={() => {
                        setDateChoice('custom');
                        setScheduledDate(date);
                        if (isSameDay(date, new Date())) setScheduleTime(getDefaultTimeForToday());
                        setDatePickerVisible(false);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={date.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' })}
                    >
                      <Text style={[styles.calendarDayText, selected && styles.calendarDayTextSelected, disabled && styles.calendarDayTextDisabled]}>{day}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
            <View style={styles.calendarFooter}>
              <TouchableOpacity
                onPress={() => setDatePickerVisible(false)}
                style={styles.calendarFooterButton}
              >
                <Text style={styles.calendarCancelText}>Đóng</Text>
              </TouchableOpacity>
              {scheduledDate && (
                <TouchableOpacity
                  onPress={() => {
                    setDateChoice(null);
                    setScheduledDate(null);
                    setDatePickerVisible(false);
                  }}
                  style={styles.calendarFooterButton}
                >
                  <Text style={styles.calendarClearText}>Bỏ ngày hẹn</Text>
                </TouchableOpacity>
              )}
            </View>
          </Animated.View>
        </View>
      </Modal>
      <Modal
        visible={timePickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTimePickerVisible(false)}
      >
        <View style={styles.pickerBackdrop}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <Animated.View style={[styles.timePickerCard, shadow, timePickerMotion]}>
              <Text style={styles.timePickerTitle}>Chọn giờ hẹn</Text>
              <Text style={styles.timePickerHint}>Nhập theo định dạng 24 giờ, ví dụ 1430 là 14:30.</Text>
              <TextInput
                autoFocus
                style={styles.customTimeInput}
                value={customTimeDigits}
                onChangeText={(value) => {
                  setCustomTimeDigits(value.replace(/\D/g, '').slice(0, 4));
                  setCustomTimeError('');
                }}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="1430"
                placeholderTextColor={colors.textSecondary}
                accessibilityLabel="Giờ và phút, nhập 4 chữ số"
              />
              {!!customTimeError && <Text style={styles.customTimeError}>{customTimeError}</Text>}
              <View style={styles.timePickerActions}>
                <TouchableOpacity style={styles.timeCancelButton} onPress={() => setTimePickerVisible(false)}>
                  <Text style={styles.timeCancelText}>Hủy</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.timeSaveButton} onPress={saveCustomTime}>
                  <Text style={styles.timeSaveText}>Chọn giờ</Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: '#E4ECE8',
    borderRadius: 16,
    padding: 5,
    marginBottom: spacing.md,
  },
  modeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
  },
  modeOptionSelected: {
    backgroundColor: colors.primary,
    elevation: 3,
  },
  modeText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  modeTextSelected: { color: '#fff', fontWeight: '800' },
  formCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: spacing.md,
    borderTopWidth: 3,
    borderTopColor: colors.accent,
    borderWidth: 1,
    borderColor: colors.border,
  },
  formHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  formIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinIcon: { backgroundColor: colors.surfaceMuted },
  formTitle: { ...typography.body, fontSize: 18, fontWeight: '800' },
  formSubtitle: { ...typography.subtitle, fontSize: 12, marginTop: 2 },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#F2F7F4',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  fieldLabel: {
    ...typography.label,
    marginBottom: spacing.xs,
  },
  typeOptions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm, marginBottom: spacing.md },
  typeOption: {
    width: '100%',
    minHeight: 96,
    justifyContent: 'space-between',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
  },
  typeOptionSelected: { borderColor: colors.primary, borderWidth: 2 },
  typeOptionTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  typeCheck: { width: 22, height: 22, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  typeOptionText: { color: colors.textPrimary, fontSize: 14, fontWeight: '800' },
  typeOptionTextSelected: { color: colors.primary },
  optionalLabel: { color: colors.textSecondary, fontSize: 10 },
  namePreview: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -spacing.sm, marginBottom: spacing.md },
  namePreviewText: { flex: 1, color: colors.textSecondary, fontSize: 11 },
  namePreviewValue: { color: colors.textPrimary, fontWeight: '800' },
  scheduleHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  dateOptions: { flexDirection: 'row', gap: 5, marginBottom: spacing.sm },
  dateOption: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted },
  dateOptionSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary, borderWidth: 1.5 },
  dateOptionText: { color: colors.textSecondary, fontSize: 10, fontWeight: '700' },
  dateOptionTextSelected: { color: colors.primary, fontWeight: '800' },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  timeLabelWrap: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  timeLabel: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  timeUnavailable: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
  timeValueButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  timeValueText: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  inviteHint: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.sm },
  inviteHintText: { flex: 1, color: colors.textSecondary, fontSize: 11 },
  createErrorBox: { backgroundColor: '#FFF1ED', borderRadius: radius.md, padding: spacing.sm, marginBottom: spacing.sm, gap: 6 },
  createErrorText: { color: colors.accentText, fontSize: 12 },
  loadingButtonContent: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pickerBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: '#0006' },
  datePickerCard: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  calendarArrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  calendarMonthTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '800', textTransform: 'capitalize' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarCell: { width: '14.2857%', height: 40, alignItems: 'center', justifyContent: 'center' },
  calendarWeekday: { color: colors.textSecondary, fontSize: 11, fontWeight: '800' },
  calendarDay: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  calendarDaySelected: { backgroundColor: colors.primary },
  calendarDayDisabled: { opacity: 0.35 },
  calendarDayText: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  calendarDayTextSelected: { color: '#fff', fontWeight: '900' },
  calendarDayTextDisabled: { color: colors.textSecondary },
  calendarFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  calendarFooterButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  calendarCancelText: { color: colors.textSecondary, fontWeight: '700' },
  calendarClearText: { color: colors.danger, fontWeight: '700' },
  timePickerCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  timePickerTitle: { ...typography.title, fontSize: 20 },
  timePickerHint: { ...typography.subtitle, marginTop: spacing.xs, marginBottom: spacing.md },
  customTimeInput: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: spacing.md, color: colors.textPrimary, fontSize: 22, fontWeight: '800', letterSpacing: 3, textAlign: 'center' },
  customTimeError: { color: colors.danger, fontSize: 12, marginTop: spacing.xs },
  timePickerActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.md },
  timeCancelButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  timeCancelText: { color: colors.textSecondary, fontWeight: '700' },
  timeSaveButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.primary },
  timeSaveText: { color: '#fff', fontWeight: '800' },
  helperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: -spacing.xs,
    marginBottom: spacing.sm,
  },
  helperText: { color: colors.textSecondary, fontSize: 10, fontWeight: '500' },
  input: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 7,
    fontSize: 15,
    color: colors.textPrimary,
  },
  codeInput: {
    letterSpacing: 2,
    fontWeight: '700',
    fontSize: 18,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  primaryButtonText: {
    ...typography.button,
    color: '#fff',
  },
});
