import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { MedicationLog } from '@/types';
import { addDays, todayISO } from '@/utils';

interface MedicationCalendarProps {
  logs: MedicationLog[];
  /** Number of weeks to show, ending on today. Default 6 weeks. */
  weeks?: number;
}

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * A GitHub-style month grid showing how many medication doses were taken each
 * day for the trailing window. Empty days are muted; days with taken doses
 * darken with the count. Skipped-only days show a small dot.
 */
export function MedicationCalendar({ logs, weeks = 6 }: MedicationCalendarProps) {
  const theme = useTheme();

  // Build a { date -> { taken, skipped } } tally from the logs.
  const tally = useMemo(() => {
    const map = new Map<string, { taken: number; skipped: number }>();
    for (const log of logs) {
      const entry = map.get(log.date) ?? { taken: 0, skipped: 0 };
      if (log.status === 'taken') entry.taken += 1;
      else if (log.status === 'skipped') entry.skipped += 1;
      map.set(log.date, entry);
    }
    return map;
  }, [logs]);

  // Compute the grid: end on today, walk back weeks*7 days.
  const days = useMemo(() => {
    const today = todayISO();
    const totalDays = weeks * 7;
    const end = new Date(`${today}T00:00:00`);
    // Align the grid so today falls on its natural weekday column.
    const list: { date: string; weekday: number }[] = [];
    for (let i = totalDays - 1; i >= 0; i -= 1) {
      const iso = addDays(today, -i);
      const weekday = new Date(`${iso}T00:00:00`).getDay();
      list.push({ date: iso, weekday });
    }
    // Prepend blanks so first column matches the first day's weekday.
    const firstWeekday = list[0]!.weekday;
    return { list, leadBlanks: firstWeekday, end };
  }, [weeks]);

  function shadeFor(date: string): { bg: string; opacity: number } {
    const entry = tally.get(date);
    if (!entry || (entry.taken === 0 && entry.skipped === 0)) {
      return { bg: theme.colors.backgroundDim, opacity: 1 };
    }
    if (entry.taken === 0 && entry.skipped > 0) {
      return { bg: theme.colors.danger, opacity: 0.25 };
    }
    // 1 → 0.35, 2 → 0.55, 3 → 0.75, 4+ → 1
    const stops = [0.35, 0.55, 0.75, 1];
    const idx = Math.min(entry.taken - 1, stops.length - 1);
    return { bg: theme.colors.accent, opacity: stops[idx]! };
  }

  const totalTaken = useMemo(() => logs.filter((l) => l.status === 'taken').length, [logs]);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text variant="label" color="textMuted">
          Log · last {weeks} weeks
        </Text>
        <Text variant="caption" color="textFaint">
          {totalTaken} taken
        </Text>
      </View>
      <View style={styles.grid}>
        {WEEKDAY_LABELS.map((label, i) => (
          <View key={`col-${i}`} style={styles.col}>
            <Text variant="caption" color="textFaint" style={styles.weekdayLabel}>
              {label}
            </Text>
            {/* Blank cells for lead-in offset, then the day cells that fall on this weekday. */}
            {days.list
              .filter((d) => d.weekday === i)
              .map((d) => {
                const shade = shadeFor(d.date);
                const isToday = d.date === todayISO();
                return (
                  <View
                    key={d.date}
                    style={[
                      styles.cell,
                      {
                        backgroundColor: shade.bg,
                        opacity: shade.opacity,
                        borderColor: isToday ? theme.colors.accent : 'transparent',
                        borderWidth: isToday ? 1.5 : 0,
                      },
                    ]}
                    accessibilityLabel={`${d.date}: ${tally.get(d.date)?.taken ?? 0} taken`}
                  />
                );
              })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginLeft: spacing.xs,
  },
  grid: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  col: {
    flex: 1,
    gap: spacing.xs,
    alignItems: 'stretch',
  },
  weekdayLabel: { textAlign: 'center', marginBottom: spacing['2xs'] },
  cell: {
    aspectRatio: 1,
    borderRadius: radius.xs,
    minHeight: 12,
  },
});
