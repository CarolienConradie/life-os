import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DatePicker } from '@/components/DatePicker';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Task } from '@/types';
import { addDays, relativeDay, todayISO } from '@/utils';

interface RescheduleSheetProps {
  task: Task | null;
  onClose: () => void;
  onPick: (dueDate?: string) => void;
}

function nextSaturday(): string {
  const day = new Date().getDay(); // 0 Sun … 6 Sat
  const delta = (6 - day + 7) % 7;
  return addDays(todayISO(), delta);
}

/** Quick date options surfaced from the swipe → reschedule action. */
export function RescheduleSheet({ task, onClose, onPick }: RescheduleSheetProps) {
  const theme = useTheme();

  const options: {
    key: string;
    label: string;
    sublabel?: string;
    icon: keyof typeof Ionicons.glyphMap;
    value?: string;
  }[] = [
    { key: 'today', label: 'Today', icon: 'today-outline', value: todayISO() },
    {
      key: 'tomorrow',
      label: 'Tomorrow',
      icon: 'arrow-forward-outline',
      value: addDays(todayISO(), 1),
    },
    {
      key: 'weekend',
      label: 'This weekend',
      sublabel: relativeDay(nextSaturday()),
      icon: 'sunny-outline',
      value: nextSaturday(),
    },
    {
      key: 'nextweek',
      label: 'Next week',
      icon: 'calendar-outline',
      value: addDays(todayISO(), 7),
    },
    { key: 'clear', label: 'Remove date', icon: 'close-circle-outline', value: undefined },
  ];

  return (
    <Modal visible={!!task} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        onPress={onClose}
      />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text variant="heading">Reschedule</Text>
              {task && (
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {task.title}
                </Text>
              )}
            </View>
            <IconButton
              icon="close"
              tone="soft"
              size={18}
              onPress={onClose}
              accessibilityLabel="Close"
            />
          </View>

          <View style={styles.options}>
            {options.map((o) => (
              <Pressable
                key={o.key}
                onPress={() => {
                  onPick(o.value);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel={o.sublabel ? `${o.label}, ${o.sublabel}` : o.label}
                style={({ pressed }) => [
                  styles.option,
                  { borderColor: theme.colors.borderSoft },
                  pressed && { backgroundColor: theme.colors.backgroundDim },
                ]}
              >
                <View style={[styles.optionIcon, { backgroundColor: theme.colors.backgroundDim }]}>
                  <Ionicons name={o.icon} size={18} color={theme.colors.textSecondary} />
                </View>
                <Text variant="body" style={{ flex: 1 }}>
                  {o.label}
                </Text>
                {o.sublabel && (
                  <Text variant="caption" color="textMuted">
                    {o.sublabel}
                  </Text>
                )}
              </Pressable>
            ))}
            {/* Any other day. Without it, a date beyond next week meant opening
                the whole edit form. */}
            {/* No value shown: it's an action here, not the current date. */}
            <DatePicker
              value={undefined}
              onChange={(date) => {
                if (!date) return;
                onPick(date);
                onClose();
              }}
              label="Pick a date…"
              allowClear={false}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['sm+'],
    paddingBottom: spacing.lg,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    // colour applied inline from the theme (see the handle View)
    marginBottom: spacing.md,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  options: { gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  optionIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
