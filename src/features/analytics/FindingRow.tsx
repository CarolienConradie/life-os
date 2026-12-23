import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { type Finding, waitingLabel } from '@/utils';

import { RangeDot } from './viz/RangeDot';

interface FindingRowProps {
  finding: Finding;
  /** The row's name inside a card that already names the subject. */
  label: string;
  divider?: boolean;
  reference?: number;
}

/**
 * A finding as one compact row, for a card that holds several on different
 * scales: a routine's run rate (a share), start time (minutes) and stopping
 * point (a step) cannot share an axis, so each carries its own range.
 *
 * Same three states as `FindingTile` and the same "tap for how sure" contract,
 * at row height.
 */
export function FindingRow({ finding, label, divider, reference }: FindingRowProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const extra = finding.ready
    ? [finding.statement, finding.precision, finding.detail]
    : [finding.blocked ?? finding.gap];
  const lines = extra.filter((l): l is string => !!l);

  return (
    <Pressable
      onPress={() => setOpen((v) => !v)}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      accessibilityLabel={`${label}: ${
        finding.ready ? (finding.figure ?? finding.statement) : waitingLabel(finding)
      }`}
      style={[
        styles.row,
        divider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.borderSoft,
        },
      ]}
    >
      <View style={styles.head}>
        <Text variant="body" color={finding.ready ? 'text' : 'textMuted'} style={styles.label}>
          {label}
        </Text>
        <Text variant="bodyStrong" color={finding.ready ? 'text' : 'textMuted'}>
          {finding.ready
            ? (finding.figure ?? '')
            : finding.blocked
              ? '–'
              : `${finding.n}/${finding.needed}`}
        </Text>
        <Text variant="caption" color="textMuted">
          {open ? '‹' : '›'}
        </Text>
      </View>
      {finding.ready && finding.estimate && (
        <RangeDot estimate={finding.estimate} reference={reference} />
      )}
      {open &&
        lines.map((line) => (
          <Text key={line} variant="caption" color="textMuted" style={styles.line}>
            {line}
          </Text>
        ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, paddingVertical: spacing.sm, gap: spacing.xs, justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  label: { flex: 1 },
  line: { lineHeight: 18 },
});
