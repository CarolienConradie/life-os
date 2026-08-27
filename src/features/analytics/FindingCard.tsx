import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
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
 */
export function FindingCard({ finding }: FindingCardProps) {
  const theme = useTheme();

  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.head}>
        <Text variant="bodyStrong" style={styles.title}>
          {finding.title}
        </Text>
        <View style={[styles.count, { backgroundColor: theme.colors.backgroundDim }]}>
          <Text variant="caption" color="textFaint">
            n={finding.n}
          </Text>
        </View>
      </View>

      {finding.ready ? (
        <>
          <Text variant="body" color="textSecondary">
            {finding.statement}
          </Text>
          {finding.detail && (
            <Text variant="caption" color="textFaint">
              {finding.detail}
            </Text>
          )}
        </>
      ) : (
        <Text variant="body" color="textFaint">
          {waitingLabel(finding)}
        </Text>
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
