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
 */
export function MoodOverTimeCard({ series }: MoodOverTimeCardProps) {
  const theme = useTheme();

  return (
    <Card padding={16} style={styles.card}>
      <Block
        title="Mood over time"
        subtitle="Morning, check-ins and evening · 1–10"
        avg={series.avg}
        count={series.count}
        scale={MOOD_SCALE_MAX}
      >
        <LineChart
          series={[{ values: series.values, color: theme.colors.accentDeep }]}
          min={1}
          max={MOOD_SCALE_MAX}
          height={140}
          labels={series.labels}
        />
      </Block>
    </Card>
  );
}

function Block({
  title,
  subtitle,
  avg,
  count,
  scale,
  children,
}: {
  title: string;
  subtitle: string;
  avg: number | null;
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
            {faceFor(avg, scale).glyph} Avg {avg.toFixed(1)} · {count}{' '}
            {count === 1 ? 'day' : 'days'}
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
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  titles: { flex: 1, gap: spacing['2xs'] },
});
