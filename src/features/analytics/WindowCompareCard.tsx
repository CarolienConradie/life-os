import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { WindowComparison } from '@/utils';

interface WindowCompareCardProps {
  rows: WindowComparison[];
  /** Length of each window, for the column headings. */
  days: number;
}

/**
 * This window against the one before it.
 *
 * Two numbers and their difference, per measure — deliberately not a chart. A
 * pair of bars for two values invites reading the *ratio of the bars*, which for
 * a 1–10 scale with no zero is meaningless; the numbers themselves are the
 * honest form. (See `references/choosing-a-form.md`: sometimes the answer is not
 * a chart.)
 *
 * The delta carries a direction and no judgement: the arrow is a neutral ink
 * colour, never green for up and red for down. Up is not good — a rise in
 * stress and a rise in mood are the same arrow — and the moment the app grades
 * these it starts changing what it is measuring.
 */
export function WindowCompareCard({ rows, days }: WindowCompareCardProps) {
  const theme = useTheme();

  return (
    <Card padding={18} style={styles.card}>
      <View>
        <Text variant="bodyStrong">Against the {days} days before</Text>
        <Text variant="caption" color="textMuted">
          Daily means, each window counted on its own
        </Text>
      </View>

      <View style={styles.headRow}>
        <Text variant="caption" color="textFaint" style={styles.measureCol}>
          {' '}
        </Text>
        <Text variant="caption" color="textFaint" style={styles.valueCol}>
          Previous
        </Text>
        <Text variant="caption" color="textFaint" style={styles.valueCol}>
          Current
        </Text>
        <Text variant="caption" color="textFaint" style={styles.deltaHead}>
          Change
        </Text>
      </View>

      {rows.map((row) => (
        <View key={row.measure} style={[styles.row, { borderTopColor: theme.colors.borderSoft }]}>
          <Text variant="body" style={styles.measureCol}>
            {row.label}
          </Text>
          <Text variant="body" color="textMuted" style={styles.valueCol}>
            {row.previous == null ? '—' : row.previous.toFixed(1)}
          </Text>
          <Text variant="bodyStrong" style={styles.valueCol}>
            {row.current == null ? '—' : row.current.toFixed(1)}
          </Text>
          <View style={styles.deltaCol}>
            {row.delta == null ? (
              <Text variant="caption" color="textFaint">
                needs {row.shortfall} more
              </Text>
            ) : (
              <View style={styles.delta}>
                <Ionicons
                  name={
                    Math.abs(row.delta) < 0.05
                      ? 'remove-outline'
                      : row.delta > 0
                        ? 'arrow-up'
                        : 'arrow-down'
                  }
                  size={13}
                  color={theme.colors.textMuted}
                />
                <Text variant="caption" color="textSecondary">
                  {Math.abs(row.delta).toFixed(1)}
                </Text>
              </View>
            )}
          </View>
        </View>
      ))}

      <Text variant="caption" color="textFaint" style={styles.footnote}>
        A direction, not a verdict: a change in either direction is a measurement, and neither one
        is a score to beat.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  headRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  measureCol: { flex: 1.4 },
  valueCol: { flex: 1, textAlign: 'right' },
  deltaCol: { flex: 1.2, alignItems: 'flex-end' },
  // The body cell is a View (it holds an icon beside the number) and aligns its
  // children; the header is a bare Text, which needs the text-level equivalent
  // or the two columns drift apart.
  deltaHead: { flex: 1.2, textAlign: 'right' },
  delta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2xs'],
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing['2xs'],
    borderRadius: radius.full,
  },
  footnote: { lineHeight: 16, marginTop: spacing.xs },
});
