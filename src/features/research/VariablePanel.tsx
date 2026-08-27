import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { LineChart } from '@/components/LineChart';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { describe as describeStats, rollingMean } from '@/utils';

interface VariablePanelProps {
  label: string;
  /** The question as asked — the variable's operational definition. */
  question?: string;
  values: (number | null)[];
  min: number;
  max: number;
  /** True when a higher number is the less desirable direction. */
  inverse?: boolean;
  /** Format for the summary line; defaults to one decimal place. */
  format?: (n: number) => string;
}

const oneDp = (n: number) => n.toFixed(1);

/**
 * One variable, on its own axis: raw daily points plus 7- and 14-day rolling
 * means, with the descriptive statistics underneath.
 *
 * Three things are deliberate.
 *
 * **Its own axis, every time.** Small multiples rather than one combined chart,
 * because these variables share a 1–10 scale without measuring the same thing.
 * Putting mood and loneliness on one axis invites reading a gap between them as
 * meaningful when it is an artefact of two unrelated questions.
 *
 * **The raw series is never hidden.** The rolling means sit on top of the daily
 * points, not instead of them — a smoothed line alone hides how variable a
 * fortnight actually was, which during baseline is most of the answer.
 *
 * **`n` is always visible.** A mean of 6.4 from four days and one from forty
 * look identical otherwise.
 */
export function VariablePanel({
  label,
  question,
  values,
  min,
  max,
  inverse,
  format = oneDp,
}: VariablePanelProps) {
  const theme = useTheme();
  const stats = describeStats(values);
  const tone = inverse ? theme.colors.warning : theme.colors.accent;

  return (
    <Card padding={14} style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{label}</Text>
          {question && (
            <Text variant="caption" color="textFaint" numberOfLines={2}>
              {question}
            </Text>
          )}
        </View>
        <Text variant="caption" color="textFaint">
          n={stats.n}/{stats.ofDays}
        </Text>
      </View>

      {stats.n === 0 ? (
        <View style={[styles.empty, { backgroundColor: theme.colors.backgroundDim }]}>
          <Text variant="caption" color="textFaint">
            Not recorded yet
          </Text>
        </View>
      ) : (
        <>
          <LineChart
            series={[
              { values, color: tone },
              { values: rollingMean(values, 7), color: theme.colors.textMuted },
              { values: rollingMean(values, 14), color: theme.colors.textFaint },
            ]}
            min={min}
            max={max}
            height={96}
          />

          <View style={styles.statsRow}>
            <Stat label="mean" value={stats.mean == null ? '—' : format(stats.mean)} />
            <Stat label="sd" value={stats.sd == null ? '—' : format(stats.sd)} />
            <Stat label="median" value={stats.median == null ? '—' : format(stats.median)} />
            <Stat
              label="range"
              value={
                stats.min == null || stats.max == null
                  ? '—'
                  : `${format(stats.min)}–${format(stats.max)}`
              }
            />
            <Stat label="iqr" value={stats.iqr == null ? '—' : format(stats.iqr)} />
          </View>
        </>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="caption" color="textFaint">
        {label}
      </Text>
      <Text variant="caption" color="textSecondary">
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  empty: { padding: spacing['md+'], borderRadius: radius.sm, alignItems: 'center' },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
  stat: { alignItems: 'center', gap: spacing['2xs'] },
});
