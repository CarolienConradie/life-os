import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Finding } from '@/utils';
import { waitingLabel } from '@/utils';

interface FindingCardProps {
  finding: Finding;
}

/**
 * One stated finding, or the wait for it.
 *
 * Three rules from `docs/ANALYTICS-PLAN.md` §3 are enforced here rather than
 * left to whoever writes the next card:
 *
 * 1. **The n is always on screen.** A claim built on six observations must look
 *    thinner than one built on sixty, so the count sits beside the statement
 *    every time instead of only when it is flattering.
 * 2. **A finding below its gate shows the wait, not a blank.** "Needs 9 more
 *    days" is information about the dataset; silently omitting the card would
 *    make an absent finding indistinguishable from one that has nothing to say.
 * 3. **No verdict styling.** There is no good/bad colour and no icon that reads
 *    as praise or warning. During baseline the app observes; a green tick would
 *    turn an observation into a target and change the behaviour being measured.
 * 4. **The interval sits with the claim, not behind a tap.** A rate from
 *    nineteen days and a rate from nineteen hundred look identical on a card
 *    that prints only the rate, and the n alone does not tell a reader how much
 *    the number could move. It gets its own line, in the same weight as the
 *    claim's supporting detail, every time there is one.
 *
 * A card has three states, not two. Besides *stated* and *waiting* there is
 * **blocked**: enough observations, and the claim still withheld — the lowest
 * weekday that cannot be told from the next one. That is not a wait, no number
 * of further days necessarily fixes it, and a progress ring filling toward a
 * threshold it has already passed would be a lie about what is missing.
 */
export function FindingCard({ finding }: FindingCardProps) {
  const theme = useTheme();

  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.head}>
        <Text variant="bodyStrong" style={styles.title}>
          {finding.title}
        </Text>
        {finding.ready || finding.blocked ? (
          <View style={[styles.count, { backgroundColor: theme.colors.backgroundDim }]}>
            <Text variant="caption" color="textFaint">
              n={finding.n}
            </Text>
          </View>
        ) : (
          // The wait, drawn. A ring filling toward the threshold turns "not
          // yet" into visible progress — you can see the finding coming —
          // without touching the number it is waiting for. The count stays on
          // screen either way (rule 1 above); this only changes how the
          // *unfinished* half of it reads.
          <ProgressRing
            progress={finding.n / finding.needed}
            size={38}
            strokeWidth={3}
            color={theme.colors.textMuted}
            label={`${finding.n}`}
            labelSize={13}
          />
        )}
      </View>

      {finding.ready ? (
        <>
          <Text variant="body" color="textSecondary">
            {finding.statement}
          </Text>
          {/* How far the claim could move, between the claim and what it was
              made of — the order a reader needs them in. */}
          {finding.precision && (
            <Text variant="caption" color="textMuted">
              {finding.precision}
            </Text>
          )}
          {finding.detail && (
            <Text variant="caption" color="textFaint">
              {finding.detail}
            </Text>
          )}
        </>
      ) : finding.blocked ? (
        <Text variant="body" color="textFaint">
          {finding.blocked}
        </Text>
      ) : (
        <>
          <Text variant="body" color="textFaint">
            {waitingLabel(finding)} — {finding.n} of {finding.needed} so far.
          </Text>
          {/* Where the wait is, under how long it is. Same weight as `detail`
              carries for a ready finding: supporting, never the headline. */}
          {finding.gap && (
            <Text variant="caption" color="textFaint">
              {finding.gap}
            </Text>
          )}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1 },
  count: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing['2xs'],
    borderRadius: radius.full,
  },
});
