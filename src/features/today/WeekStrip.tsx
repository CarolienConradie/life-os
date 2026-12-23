import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useSettingsStore, type WeekStartDay } from '@/store/settingsStore';
import { addDays, todayISO } from '@/utils';

interface WeekStripProps {
  /** ISO date currently in focus. Defaults to today. */
  selectedDate?: string;
  onSelect?: (date: string) => void;
}

const DOW_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']; // Sun–Sat

function startOfWeek(anchor: string, weekStart: WeekStartDay): string {
  // JS Date getDay: 0=Sun..6=Sat. Roll back to the configured start.
  const d = new Date(anchor + 'T00:00:00');
  const delta = (d.getDay() - weekStart + 7) % 7;
  return addDays(anchor, -delta);
}

/**
 * Compact 7-day strip surfacing the current week at eye level on the Dashboard.
 * Tapping a day emits it via `onSelect`; without a handler the strip is a
 * read-only orientation aid. Respects the user's week-start preference.
 */
export const WeekStrip = memo(function WeekStrip({ selectedDate, onSelect }: WeekStripProps) {
  const theme = useTheme();
  const weekStart = useSettingsStore((s) => s.dateTimePrefs.weekStartDay);
  const today = todayISO();
  const anchor = selectedDate ?? today;

  const days = useMemo(() => {
    const start = startOfWeek(anchor, weekStart);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [anchor, weekStart]);

  return (
    <View style={styles.strip} accessibilityRole="tablist">
      {days.map((iso) => {
        const isToday = iso === today;
        const isSelected = iso === anchor;
        const dayNum = Number(iso.slice(-2));
        const dow = new Date(iso + 'T00:00:00').getDay();
        const isPast = iso < today;

        const bg = isToday ? theme.colors.text : isSelected ? theme.colors.surface : 'transparent';
        const dayColor = isToday
          ? theme.colors.background
          : isPast
            ? theme.colors.textMuted
            : theme.colors.text;
        const dowColor = isToday ? theme.colors.background : theme.colors.textMuted;

        return (
          <Pressable
            key={iso}
            onPress={onSelect ? () => onSelect(iso) : undefined}
            disabled={!onSelect}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            aria-selected={isSelected}
            accessibilityLabel={`${DOW_LABELS[dow]} ${dayNum}${isToday ? ', today' : ''}`}
            style={({ pressed }) => [
              styles.cell,
              { backgroundColor: bg },
              pressed && onSelect ? { opacity: 0.7 } : null,
            ]}
          >
            <Text variant="label" style={[styles.dow, { color: dowColor }]}>
              {DOW_LABELS[dow]}
            </Text>
            <Text
              variant="bodyStrong"
              style={[
                styles.day,
                {
                  color: dayColor,
                  fontWeight: isToday ? '700' : '500',
                },
              ]}
            >
              {dayNum}
            </Text>
            <View
              style={[
                styles.dot,
                {
                  backgroundColor: isToday
                    ? theme.colors.accent
                    : isPast
                      ? theme.colors.textFaint
                      : theme.colors.textFaint,
                  opacity: isToday ? 1 : isPast ? 0.5 : 0.25,
                },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    gap: spacing['xs+'],
    marginBottom: spacing.md,
  },
  cell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  dow: {
    fontSize: 11,
  },
  day: {
    fontSize: 14,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: radius.full,
  },
});
