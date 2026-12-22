import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { safeEdges } from '@/components/safeEdges';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { addDays, todayISO, toISODate } from '@/utils';

interface DatePickerProps {
  value?: string;
  onChange: (value: string | undefined) => void;
  /** Show as an inline chip trigger + modal when tapped. */
  label?: string;
  /** Include a "No date" quick option. Default: true. */
  allowClear?: boolean;
}

const QUICK_OPTIONS = (): { label: string; value: string | undefined }[] => {
  const today = todayISO();
  return [
    { label: 'Today', value: today },
    { label: 'Tomorrow', value: addDays(today, 1) },
    { label: 'This weekend', value: addDays(today, (6 - new Date().getDay() + 7) % 7 || 7) },
    { label: 'Next week', value: addDays(today, 7) },
  ];
};

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_ROW = (weekStart: number): string[] => {
  const days = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return [...days.slice(weekStart), ...days.slice(0, weekStart)];
};

export function DatePicker({
  value,
  onChange,
  label = 'Pick a date',
  allowClear = true,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  const weekStart = useSettingsStore((s) => s.dateTimePrefs.weekStartDay);

  const buttonLabel = useMemo(() => {
    if (!value) return label;
    const d = new Date(`${value}T00:00:00`);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }, [value, label]);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={[
          styles.trigger,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.border,
          },
        ]}
        accessibilityLabel={label}
      >
        <Ionicons name="calendar-outline" size={16} color={theme.colors.textSecondary} />
        <Text variant="body" color={value ? 'text' : 'textMuted'} style={styles.triggerLabel}>
          {buttonLabel}
        </Text>
        {value && allowClear && (
          <Pressable
            accessibilityRole="button"
            onPress={(e) => {
              e.stopPropagation();
              onChange(undefined);
            }}
            hitSlop={8}
            accessibilityLabel="Clear date"
          >
            <Ionicons name="close" size={14} color={theme.colors.textFaint} />
          </Pressable>
        )}
      </Pressable>

      <DatePickerModal
        visible={open}
        value={value}
        onClose={() => setOpen(false)}
        onSelect={(v) => {
          onChange(v);
          setOpen(false);
        }}
        allowClear={allowClear}
        weekStart={weekStart}
      />
    </>
  );
}

function DatePickerModal({
  visible,
  value,
  onClose,
  onSelect,
  allowClear,
  weekStart,
}: {
  visible: boolean;
  value?: string;
  onClose: () => void;
  onSelect: (value: string | undefined) => void;
  allowClear: boolean;
  weekStart: number;
}) {
  const theme = useTheme();
  const initial = value ? new Date(`${value}T00:00:00`) : new Date();
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  const grid = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const rawWeekday = firstOfMonth.getDay(); // 0=Sun
    const offset = (rawWeekday - weekStart + 7) % 7;
    const start = new Date(viewYear, viewMonth, 1 - offset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [viewYear, viewMonth, weekStart]);

  function step(months: number) {
    const next = new Date(viewYear, viewMonth + months, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  const today = todayISO();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* The close button is the named way out; the scrim is for pointers only. */}
      <Pressable
        focusable={false}
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={styles.backdrop}
        onPress={onClose}
      />
      <SafeAreaView edges={safeEdges('bottom')} style={styles.centerWrap} pointerEvents="box-none">
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <View style={styles.header}>
            <Text variant="heading">Pick a date</Text>
            <IconButton
              icon="close"
              onPress={onClose}
              tone="soft"
              size={18}
              accessibilityLabel="Close"
            />
          </View>

          <View style={styles.quickRow}>
            {QUICK_OPTIONS().map((q) => (
              <Pressable
                accessibilityRole="button"
                key={q.label}
                onPress={() => q.value && onSelect(q.value)}
                style={[styles.quickChip, { borderColor: theme.colors.border }]}
              >
                <Text variant="caption" color="textSecondary">
                  {q.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.monthHeader}>
            <IconButton
              icon="chevron-back"
              tone="soft"
              size={16}
              onPress={() => step(-1)}
              accessibilityLabel="Previous month"
            />
            <Text variant="bodyStrong">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </Text>
            <IconButton
              icon="chevron-forward"
              tone="soft"
              size={16}
              onPress={() => step(1)}
              accessibilityLabel="Next month"
            />
          </View>

          <View style={styles.weekdayRow}>
            {WEEKDAY_ROW(weekStart).map((w, i) => (
              <Text key={i} variant="caption" color="textMuted" style={styles.weekdayCell}>
                {w}
              </Text>
            ))}
          </View>

          <ScrollView style={styles.gridScroll}>
            <View style={styles.grid}>
              {grid.map((d, i) => {
                const iso = toISODate(d);
                const inMonth = d.getMonth() === viewMonth;
                const isSelected = iso === value;
                const isToday = iso === today;
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={i}
                    onPress={() => onSelect(iso)}
                    style={[
                      styles.cell,
                      isSelected && { backgroundColor: theme.colors.accent },
                      !isSelected &&
                        isToday && { borderColor: theme.colors.accent, borderWidth: 1 },
                    ]}
                    accessibilityLabel={d.toDateString()}
                  >
                    <Text
                      variant="body"
                      color={
                        isSelected
                          ? 'onPrimary'
                          : !inMonth
                            ? 'textMuted'
                            : isToday
                              ? 'accentDeep'
                              : 'text'
                      }
                    >
                      {d.getDate()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {allowClear && (
            <Button
              label="No date"
              variant="ghost"
              onPress={() => onSelect(undefined)}
              style={styles.clearBtn}
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignSelf: 'flex-start',
  },
  triggerLabel: { flexShrink: 1 },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20,18,15,0.4)',
  },
  centerWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    borderRadius: radius['2xl'],
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xl,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  quickChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['xs+'],
    borderRadius: radius.full,
    borderWidth: 1,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  weekdayRow: {
    flexDirection: 'row',
  },
  weekdayCell: { flex: 1, textAlign: 'center', paddingVertical: spacing.xs },
  gridScroll: { maxHeight: 260 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  clearBtn: { marginTop: spacing.xs },
});
