import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { WritingSummary } from '@/utils';

interface WritingThemesCardProps {
  summary: WritingSummary;
  /** Themes to show before the list is cut. The tail is a long thin drop-off of
   *  words used exactly three times; showing all of it buries the ones that
   *  actually recur. */
  limit?: number;
}

/**
 * One written source — its themes, and how much of it there is.
 *
 * The themes are chips rather than a chart because the quantity attached to
 * each ("11 days") is the point, and a bar chart of word counts invites reading
 * the *gaps* between words as meaningful, which for a hand-written list they
 * are not.
 *
 * Every theme is quotable: tapping is not needed because the line it came from
 * sits under the leading one. A word you cannot place in a sentence you wrote
 * is not a finding, it is a word.
 */
export function WritingThemesCard({ summary, limit = 8 }: WritingThemesCardProps) {
  const theme = useTheme();
  const shown = summary.themes.slice(0, limit);
  const lead = shown[0];

  return (
    <Card padding={18} style={styles.card}>
      <View>
        <Text variant="bodyStrong">{summary.label}</Text>
        <Text variant="caption" color="textMuted">
          {summary.question}
        </Text>
      </View>

      {!summary.ready ? (
        <Text variant="body" color="textFaint">
          {summary.entries === 0
            ? 'Nothing written here yet.'
            : `${summary.entries} written so far — ${summary.shortfall} more before themes mean anything.`}
        </Text>
      ) : (
        <>
          <Text variant="caption" color="textFaint">
            {summary.entries} entries · {summary.words} words · usually about {summary.typicalWords}{' '}
            words at a time
          </Text>

          {shown.length === 0 ? (
            <Text variant="body" color="textFaint">
              Nothing recurring yet — no word has come up on three separate days.
            </Text>
          ) : (
            <>
              <View style={styles.chips}>
                {shown.map((t) => (
                  <View
                    key={t.term}
                    style={[styles.chip, { backgroundColor: theme.colors.backgroundDim }]}
                  >
                    <Text variant="body">{t.term}</Text>
                    <Text variant="caption" color="textFaint">
                      {t.days}d
                    </Text>
                  </View>
                ))}
              </View>

              {lead?.example ? (
                <Text variant="caption" color="textMuted" style={styles.quote}>
                  “{lead.example}”
                </Text>
              ) : null}
            </>
          )}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  quote: { fontStyle: 'italic', marginTop: spacing.xs, lineHeight: 18 },
});
