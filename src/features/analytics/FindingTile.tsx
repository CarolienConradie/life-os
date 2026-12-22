import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { type Finding, waitingLabel } from '@/utils';

import { RangeDot } from './viz/RangeDot';
import { WaitBar } from './viz/WaitBar';

interface FindingTileProps {
  finding: Finding;
  /** A picture that says more than the range — a day curve, a strip. */
  visual?: React.ReactNode;
  /** Draw a reference on the range: zero for a change, the plan for a time. */
  reference?: number;
}

/**
 * One finding, led by its number and its shape rather than its sentences.
 *
 * The card this replaces stacked a title, a claim, an interval sentence and a
 * detail sentence in three sizes of grey, and every finding on the page looked
 * the same until you read all of it. A tile reads in the order a person looks:
 *
 *   1. what it is about (small),
 *   2. the range, drawn,
 *   3. the headline figure,
 *   4. one line of claim,
 *   5. "How sure?" — the interval in words and what the number was built from,
 *      one tap away instead of always in the way.
 *
 * Three states, each drawn differently so they cannot be mistaken for each
 * other at a glance: **stated** (accent range and figure), **waiting** (a
 * neutral bar filling toward the evidence gate), and **blocked** (enough
 * observations, claim withheld — no bar, because nothing is filling).
 */
export function FindingTile({ finding, visual, reference }: FindingTileProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  // "How sure?" only where there is an interval to be sure about. A count —
  // "stood down 3 times" — has none, and the toggle would promise one.
  const toggle = !finding.ready ? 'Why waiting?' : finding.precision ? 'How sure?' : 'Details';
  const extra = finding.ready
    ? [finding.precision, finding.detail].filter(Boolean)
    : [finding.gap].filter(Boolean);

  return (
    <Card padding={spacing.lg} style={styles.tile}>
      <Text variant="caption" color="textMuted" numberOfLines={2}>
        {finding.title}
      </Text>

      {finding.ready ? (
        (visual ??
        (finding.estimate && (
          <RangeDot estimate={finding.estimate} reference={reference} showEnds />
        )))
      ) : finding.blocked ? null : (
        <WaitBar n={finding.n} needed={finding.needed} unit={finding.unit} />
      )}

      {/* A figure only when there is one to state. A large dash on a waiting
          tile was the loudest thing on it, and said nothing. */}
      {finding.ready && (
        <View style={styles.figureRow}>
          <Text variant="title" style={styles.figure}>
            {finding.figure ?? `${finding.n}`}
          </Text>
          <Text variant="caption" color="textMuted">
            n={finding.n}
          </Text>
        </View>
      )}

      <Text
        variant="body"
        color={finding.ready ? 'textSecondary' : 'textMuted'}
        style={styles.claim}
      >
        {finding.ready
          ? finding.statement
          : (finding.blocked ?? `${waitingLabel(finding)} before this can be said.`)}
      </Text>

      {extra.length > 0 && (
        <Pressable
          onPress={() => setOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          accessibilityLabel={toggle}
          hitSlop={8}
        >
          <Text variant="caption" style={{ color: theme.colors.accentDeep }}>
            {toggle} {open ? '‹' : '›'}
          </Text>
        </Pressable>
      )}
      {open &&
        extra.map((line) => (
          <Text key={line} variant="caption" color="textMuted" style={styles.extra}>
            {line}
          </Text>
        ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  // Grows to fill a row and wraps below ~260pt, so two sit side by side on a
  // wide screen and one per row on a phone.
  tile: { gap: spacing.sm, flexGrow: 1, flexBasis: 260 },
  figureRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  figure: { flexShrink: 1 },
  claim: { lineHeight: 21 },
  extra: { lineHeight: 18 },
});
