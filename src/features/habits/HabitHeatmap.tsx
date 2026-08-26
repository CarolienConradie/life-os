import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { HABIT_CATEGORY_BY_ID } from '@/constants/habits';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Habit } from '@/types';
import { addDays, completionsOn, todayISO, weekStartISO } from '@/utils';

interface HabitHeatmapProps {
  habit: Habit;
  weeks?: number;
}

/**
 * A calendar heatmap of completion history — columns are weeks (oldest → now),
 * rows are weekdays (Mon → Sun). Cell intensity reflects how much of the daily
 * target was met. The quiet, GitHub-style grid makes consistency legible at a
 * glance.
 */
export function HabitHeatmap({ habit, weeks = 13 }: HabitHeatmapProps) {
  const theme = useTheme();
  const accent = habit.color || HABIT_CATEGORY_BY_ID[habit.category]?.color || theme.colors.accent;
  const target = Math.max(1, habit.targetPerPeriod);
  const today = todayISO();

  const columns = useMemo(() => {
    const startMonday = weekStartISO(addDays(today, -7 * (weeks - 1)));
    return Array.from({ length: weeks }, (_, w) => {
      const weekStart = addDays(startMonday, w * 7);
      return Array.from({ length: 7 }, (_, d) => addDays(weekStart, d));
    });
  }, [today, weeks]);

  return (
    <View style={styles.wrap}>
      <View style={styles.grid}>
        {columns.map((week, wi) => (
          <View key={wi} style={styles.column}>
            {week.map((date) => {
              const future = date > today;
              const count = completionsOn(habit, date);
              const intensity = Math.min(1, count / target);
              return (
                <View
                  key={date}
                  style={[
                    styles.cell,
                    {
                      backgroundColor:
                        count > 0 ? accent : future ? 'transparent' : theme.colors.backgroundDim,
                      opacity: count > 0 ? 0.35 + 0.65 * intensity : future ? 0 : 1,
                      borderColor: date === today ? accent : 'transparent',
                      borderWidth: date === today ? 1 : 0,
                    },
                  ]}
                />
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.legend}>
        <Text variant="caption" color="textFaint">
          Less
        </Text>
        {[0.15, 0.4, 0.7, 1].map((o) => (
          <View key={o} style={[styles.legendCell, { backgroundColor: accent, opacity: o }]} />
        ))}
        <Text variant="caption" color="textFaint">
          More
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing['sm+'] },
  grid: { flexDirection: 'row', gap: spacing.xs, justifyContent: 'space-between' },
  column: { gap: spacing.xs, flex: 1 },
  cell: { width: '100%', aspectRatio: 1, borderRadius: 3, minHeight: 10 },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    justifyContent: 'flex-end',
  },
  legendCell: { width: 11, height: 11, borderRadius: 3 },
});
