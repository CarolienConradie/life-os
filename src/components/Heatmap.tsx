import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { ISODateString } from '@/types';
import { addDays, todayISO, weekStartISO } from '@/utils';

import { Text } from './Text';

interface HeatmapProps {
  /** Intensity 0–1 for a past/today date (0 = empty). */
  getIntensity: (date: ISODateString) => number;
  weeks?: number;
  color: string;
  legend?: boolean;
}

/**
 * Generic calendar heatmap — columns are weeks (Mon→Sun rows), oldest → now.
 * Cell opacity scales with intensity; future cells are blank. Reused for the
 * gratitude streak and other day-keyed signals.
 */
export function Heatmap({ getIntensity, weeks = 12, color, legend = true }: HeatmapProps) {
  const theme = useTheme();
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
              const intensity = future ? 0 : Math.max(0, Math.min(1, getIntensity(date)));
              const filled = intensity > 0;
              return (
                <View
                  key={date}
                  style={[
                    styles.cell,
                    {
                      backgroundColor: filled
                        ? color
                        : future
                          ? 'transparent'
                          : theme.colors.backgroundDim,
                      opacity: filled ? 0.35 + 0.65 * intensity : future ? 0 : 1,
                      borderColor: date === today ? color : 'transparent',
                      borderWidth: date === today ? 1 : 0,
                    },
                  ]}
                />
              );
            })}
          </View>
        ))}
      </View>
      {legend && (
        <View style={styles.legend}>
          <Text variant="caption" color="textFaint">
            Less
          </Text>
          {[0.15, 0.4, 0.7, 1].map((o) => (
            <View key={o} style={[styles.legendCell, { backgroundColor: color, opacity: o }]} />
          ))}
          <Text variant="caption" color="textFaint">
            More
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing['sm+'] },
  // Centred, because the columns no longer stretch: a five-week grid pinned
  // left leaves half the card empty and reads as a rendering fault.
  grid: { flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' },
  column: { gap: spacing.xs, flex: 1, alignItems: 'flex-start', maxWidth: 26 },
  // `maxWidth` matters as much as `minHeight`: the columns flex to fill the
  // card, so a short window (five weeks rather than twelve) inflated the cells
  // into tiles the size of buttons. A calendar reads as a calendar at roughly
  // this size and stops looking like one well before 40pt.
  cell: { width: '100%', maxWidth: 26, aspectRatio: 1, borderRadius: 3, minHeight: 9 },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    justifyContent: 'flex-end',
  },
  legendCell: { width: 11, height: 11, borderRadius: 3 },
});
