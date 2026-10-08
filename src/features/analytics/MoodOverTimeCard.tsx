import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { LineChart } from '@/components/LineChart';
import { Text } from '@/components/Text';
import { faceFor, MOOD_SCALE_MAX } from '@/constants/mood';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { MoodSeries } from '@/utils';

interface MoodOverTimeCardProps {
  series: MoodSeries;
}

/**
 * Mood, day by day, from every surface that asks for it.
 *
 * The series starts at the first answer on the current 1–10 scale. Check-ins
 * from before the scale change are excluded rather than converted or drawn
 * alongside — see `buildMoodSeries`. They are still stored and still exported;
 * they are simply not part of this measurement.
 *
 * The average is stated as days, not answers: a day checked in on three times
 * is still one day, and saying "9 check-ins" would imply a larger sample than
 * the series actually has.
 *
 * And it comes with its range, drawn as a band behind the line. A month of
 * daily moods is the textbook case for the effective-sample correction: one
 * day's mood carries into the next, so the month is worth fewer independent
 * days than it has, and an average stated without that reads as more settled
 * than it is.
 */
export function MoodOverTimeCard({ series }: MoodOverTimeCardProps) {
  const theme = useTheme();

  return (
    <Card padding={16} style={styles.card}>
      <Block
        title="Mood over time"
        subtitle="Morning, check-ins and evening · 1–10"
        avg={series.avg}
        range={series.avgRange}
        rangeUnknown={series.avgRangeUnknown}
        count={series.count}
        scale={MOOD_SCALE_MAX}
      >
        <LineChart
          series={[{ values: series.values, color: theme.colors.accentDeep }]}
          min={1}
          max={MOOD_SCALE_MAX}
          height={140}
          labels={series.labels}
          band={
            series.avgRange && series.avg != null
              ? {
                  low: series.avgRange.low,
                  high: series.avgRange.high,
                  mid: series.avg,
                  color: theme.colors.accent,
                }
              : undefined
          }
        />
        {series.avgRangeUnknown && (
          <Text variant="caption" color="textFaint" style={styles.note}>
            These days move together so closely that they cannot say where the average sits —{' '}
            {series.count} days, worth barely one independent one. More days, or days that vary,
            will narrow it.
          </Text>
        )}
        {series.avgRange && (
          <Text variant="caption" color="textFaint" style={styles.note}>
            The band is where the average plausibly sits, {series.avgRange.low.toFixed(1)}–
            {series.avgRange.high.toFixed(1)}.
            {/* The carry-over is mentioned only when it actually cost something.
                Stating it on a series without it read "wider because of
                carry-over — worth 24 independent days" out of 24. */}
            {series.effectiveDays != null && series.effectiveDays < series.count * 0.9
              ? ` It is wider than ${series.count} days alone would give, because one day's mood carries into the next — together they are worth about ${Math.round(series.effectiveDays)} independent days.`
              : ''}
          </Text>
        )}
      </Block>
    </Card>
  );
}

function Block({
  title,
  subtitle,
  avg,
  range,
  rangeUnknown,
  count,
  scale,
  children,
}: {
  title: string;
  subtitle: string;
  avg: number | null;
  range: { low: number; high: number } | null;
  rangeUnknown: boolean;
  count: number;
  scale: number;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <View style={styles.titles}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="caption" color="textFaint">
            {subtitle}
          </Text>
        </View>
        {avg != null && (
          <Text variant="caption" color="textMuted">
            {faceFor(avg, scale).glyph} Avg {avg.toFixed(1)}
            {range
              ? ` (${range.low.toFixed(1)}–${range.high.toFixed(1)})`
              : rangeUnknown
                ? ' (range unknown)'
                : ''}{' '}
            · {count} {count === 1 ? 'day' : 'days'}
          </Text>
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xl, paddingVertical: spacing.xs },
  block: { gap: spacing.md },
  note: { lineHeight: 18 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  titles: { flex: 1, gap: spacing['2xs'] },
});
