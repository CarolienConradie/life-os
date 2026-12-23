import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { DatePicker } from '@/components/DatePicker';
import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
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

  // The shared sheet: a tray on a phone, a card in the middle on a desktop. It
  // was its own bottom tray, stretched across the whole window there.
  return (
    <SheetOrModal visible={!!task} onClose={onClose} title="Reschedule">
      <View style={styles.body}>
        {task && (
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {task.title}
          </Text>
        )}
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
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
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
