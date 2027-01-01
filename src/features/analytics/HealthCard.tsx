import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { LineChart } from '@/components/LineChart';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { HealthMetric } from '@/types';
import { formatHealth, healthLabel, type HealthSeries } from '@/utils';

const CLOCK_TIMES = new Set<HealthMetric>(['bedtime', 'wakeTime']);

const dayCount = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** How far off the average could be, when the days can say. */
function giveOrTake({ metric, average }: HealthSeries): string {
  if (!average || !Number.isFinite(average.interval.low)) return '';
  const margin = average.interval.high - average.value;
  // A clock time is out by minutes, not by another clock time.
  const figure = formatHealth(CLOCK_TIMES.has(metric) ? 'asleep' : metric, margin);
  return /[1-9]/.test(figure) ? `, give or take ${figure}` : '';
}

/**
 * Figures that belong together: one drawn, the rest as rows that take its
 * place when tapped. Each keeps its own scale, so no two share a chart and
 * none can be read against another.
 */
export function HealthCard({ series }: { series: HealthSeries[] }) {
  const theme = useTheme();
  const [picked, setPicked] = useState(series[0]?.metric);
  const shown = series.find((s) => s.metric === picked) ?? series[0];
  if (!shown) return null;

  const { metric, lowest, highest, average, n, needed } = shown;
  // A flat line sits mid-chart rather than on an edge.
  const pad = lowest !== null && highest !== null ? (highest - lowest) * 0.1 || 1 : 1;
  const hasRange = average !== null && Number.isFinite(average.interval.low);

  return (
    <Card padding={16}>
      <Text variant="bodyStrong">{healthLabel(metric)}</Text>
      {average ? (
        <Text variant="caption" color="textMuted">
          {formatHealth(metric, average.value)} on average over {dayCount(n)}
          {giveOrTake(shown)}
        </Text>
      ) : (
        <Text variant="caption" color="textMuted">
          {n === 0
            ? 'Nothing in this window'
            : `${dayCount(n)} so far. The average needs ${needed - n} more`}
        </Text>
      )}

      {lowest !== null && highest !== null && (
        <View style={styles.chart}>
          <LineChart
            series={[{ values: shown.values, color: theme.colors.accentDeep }]}
            min={lowest - pad}
            max={highest + pad}
            height={120}
            labels={shown.labels}
            band={
              average && hasRange
                ? {
                    low: Math.max(average.interval.low, lowest - pad),
                    high: Math.min(average.interval.high, highest + pad),
                    mid: average.value,
                    color: theme.colors.accent,
                  }
                : undefined
            }
          />
          <Text variant="caption" color="textMuted">
            From {formatHealth(metric, lowest)} to {formatHealth(metric, highest)}
          </Text>
        </View>
      )}

      {series.length > 1 && (
        <View accessibilityRole="tablist" style={styles.rows}>
          {series.map((s) => {
            const active = s.metric === metric;
            const figure = s.average
              ? formatHealth(s.metric, s.average.value)
              : `${s.n}/${s.needed}`;
            return (
              <Pressable
                key={s.metric}
                onPress={() => setPicked(s.metric)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                aria-selected={active}
                accessibilityLabel={`${healthLabel(s.metric)}, ${
                  s.average ? `${figure} on average` : `${s.n} of ${s.needed} days`
                }`}
                style={({ pressed }) => [
                  styles.row,
                  active && { backgroundColor: theme.colors.accentSoft },
                  pressed && { opacity: theme.interaction.pressedOpacity },
                ]}
              >
                <Text variant="body" color={active ? 'accentDeep' : 'text'} style={styles.label}>
                  {healthLabel(s.metric)}
                </Text>
                <Text
                  variant={s.average ? 'bodyStrong' : 'caption'}
                  color={active ? 'accentDeep' : s.average ? 'text' : 'textMuted'}
                >
                  {figure}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  chart: { marginTop: spacing.md, gap: spacing.xs },
  rows: { marginTop: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 44,
    paddingHorizontal: spacing['sm+'],
    marginHorizontal: -spacing['sm+'],
    borderRadius: radius.md,
  },
  label: { flex: 1 },
});
