import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { DailyObservation } from '@/utils';
import { coverage, longestGap } from '@/utils';

interface CoverageRow {
  label: string;
  values: (number | null)[];
}

interface CoveragePanelProps {
  rows: DailyObservation[];
}

/**
 * How complete the dataset is — deliberately the first thing on the screen.
 *
 * During baseline this matters more than any value in it. A mean over three
 * answered days is not a description of a fortnight, and a variable that looks
 * flat because it was recorded twice looks exactly like one that is genuinely
 * stable. Nothing below this panel is safe to read without it.
 *
 * `longest gap` is shown next to the percentage because they say different
 * things: 50% scattered across a fortnight is a usable series; the same 50% as
 * one solid week of silence is two short series with a hole between them.
 */
export function CoveragePanel({ rows }: CoveragePanelProps) {
  const theme = useTheme();

  const series: CoverageRow[] = [
    { label: 'Morning check-in', values: rows.map((r) => r.morning_state_coverage || null) },
    { label: 'Evening check-in', values: rows.map((r) => r.evening_state_coverage || null) },
    { label: 'Gratitude', values: rows.map((r) => (r.gratitude_completed ? 1 : null)) },
    { label: 'Intention', values: rows.map((r) => (r.intention_present ? 1 : null)) },
    { label: 'Reflection', values: rows.map((r) => (r.reflection_completed ? 1 : null)) },
    { label: 'Midday check-ins', values: rows.map((r) => r.mood_checkin_count || null) },
    { label: 'Habits', values: rows.map((r) => r.habit_completion_rate) },
  ];

  const morningDays = coverage(series[0]!.values).answered;
  const eveningDays = coverage(series[1]!.values).answered;

  return (
    <Card padding={16} style={styles.card}>
      <View>
        <Text variant="bodyStrong">Coverage</Text>
        <Text variant="caption" color="textMuted">
          Read this before anything else — {rows.length} days in view
        </Text>
      </View>

      {morningDays === 0 && eveningDays === 0 && (
        <View style={[styles.notice, { backgroundColor: theme.colors.backgroundDim }]}>
          <Text variant="caption" color="textMuted">
            No state check-ins recorded yet. Complete a morning or evening ritual and this fills in.
          </Text>
        </View>
      )}

      <View style={styles.rows}>
        {series.map((row) => {
          const c = coverage(row.values);
          const gap = longestGap(row.values);
          const pct = c.rate == null ? 0 : Math.round(c.rate * 100);
          return (
            <View key={row.label} style={styles.row}>
              <Text variant="caption" color="textMuted" style={styles.rowLabel}>
                {row.label}
              </Text>
              <View style={[styles.bar, { backgroundColor: theme.colors.backgroundDim }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${pct}%`,
                      backgroundColor: pct === 0 ? 'transparent' : theme.colors.accent,
                    },
                  ]}
                />
              </View>
              <Text variant="caption" color="textFaint" style={styles.rowValue}>
                {c.answered}/{c.total}
                {gap > 1 ? ` · gap ${gap}d` : ''}
              </Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.lg },
  notice: { padding: spacing.md, borderRadius: radius.sm },
  rows: { gap: spacing['sm+'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowLabel: { width: 104 },
  bar: { flex: 1, height: 8, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.xs },
  rowValue: { width: 84, textAlign: 'right' },
});
