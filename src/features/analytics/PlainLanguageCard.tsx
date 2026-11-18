import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Skeleton } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { AI_OFF_IN_DEMO_MESSAGE, IS_DEMO_BUILD } from '@/constants/demo';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { PhrasedSummary } from '@/services/phrasingService';

interface PlainLanguageCardProps {
  summary: PhrasedSummary | null;
  loading: boolean;
}

/**
 * The generated paragraph, labelled as one.
 *
 * Two things this card is careful about, both of which are the reason it can
 * exist on a page governed by `docs/ANALYTICS-PLAN.md` at all:
 *
 * 1. **It says a machine wrote it, by name.** Not a disclaimer in settings — on
 *    the card, under the words. A sentence that reads like the app's own voice
 *    while carrying a model's phrasing is the one shape this feature must not
 *    take.
 * 2. **It never stands alone.** The computed findings are directly below it,
 *    unchanged, and this card renders nothing at all when the paragraph is
 *    missing or was rejected. So the page is complete without it, and the
 *    paragraph is a way in rather than a replacement — which is what keeps the
 *    numbers, not the prose, as the thing of record.
 */
export function PlainLanguageCard({ summary, loading }: PlainLanguageCardProps) {
  const theme = useTheme();

  // The public demo has no account and no language model behind it. The page
  // is complete without the paragraph, but a visitor reading about the feature
  // should not be left to wonder where it went.
  if (IS_DEMO_BUILD) {
    return (
      <Card padding={16} style={styles.card} tone="muted">
        <View style={styles.attribution}>
          <Ionicons name="sparkles-outline" size={12} color={theme.colors.textFaint} />
          <Text variant="caption" color="textMuted" style={styles.attributionText}>
            {AI_OFF_IN_DEMO_MESSAGE}
          </Text>
        </View>
      </Card>
    );
  }

  if (loading) {
    return (
      <Card padding={16} style={styles.card}>
        <Skeleton width="90%" height={14} />
        <Skeleton width="70%" height={14} />
      </Card>
    );
  }

  // Nothing to show, and nothing to apologise for: a rejected or unavailable
  // paragraph is an absent addition, not a broken feature.
  if (!summary) return null;

  return (
    <Card padding={16} style={styles.card}>
      <Text variant="body" color="textSecondary">
        {summary.text}
      </Text>
      <View style={styles.attribution}>
        <Ionicons name="sparkles-outline" size={12} color={theme.colors.textFaint} />
        <Text variant="caption" color="textFaint" style={styles.attributionText}>
          Wording by {summary.model}, over the figures below. It was given the finished sentences
          and nothing else, and anything it wrote that added a number, advised or explained was
          discarded rather than shown.
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  attribution: { flexDirection: 'row', gap: spacing.xs },
  attributionText: { flex: 1 },
});
