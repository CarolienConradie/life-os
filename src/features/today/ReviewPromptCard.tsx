import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useValuesStore } from '@/store/valuesStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { reviewCadence } from '@/utils';

/**
 * The cadence nudge. Surfaces a weekly "step back and review" prompt once a week,
 * and a heavier quarterly "revisit your values" prompt each new quarter (which
 * takes priority when both are due). Only appears once the user has some history
 * to review, and never double-nags — completing or dismissing marks the cycle
 * done, so it re-arms only when the next week / quarter rolls over.
 */
export function ReviewPromptCard({
  onOpenReview,
  onRevisitValues,
}: {
  onOpenReview: () => void;
  onRevisitValues: () => void;
}) {
  const theme = useTheme();

  const hydrated = useSettingsStore((s) => s.hydrated);
  const lastWeeklyReviewAt = useSettingsStore((s) => s.lastWeeklyReviewAt);
  const lastQuarterlyReviewAt = useSettingsStore((s) => s.lastQuarterlyReviewAt);
  const weeklyReviewDay = useSettingsStore((s) => s.weeklyReviewDay);
  const markWeeklyReviewed = useSettingsStore((s) => s.markWeeklyReviewed);
  const markQuarterlyReviewed = useSettingsStore((s) => s.markQuarterlyReviewed);

  const habitCount = useHabitsStore((s) => s.habits.length);
  const goalCount = useGoalsStore((s) => s.goals.length);
  const valueCount = useValuesStore((s) => s.values.length);
  const reflectionCount = useReflectionStore((s) => s.reflections.length);
  const checkInCount = useWellnessStore((s) => s.checkIns.length);

  const cadence = reviewCadence({ lastWeeklyReviewAt, lastQuarterlyReviewAt, weeklyReviewDay });

  // Don't nag a brand-new, empty app — there's nothing to review yet.
  const hasHistory = habitCount > 0 || goalCount > 0 || reflectionCount > 0 || checkInCount > 0;
  // The quarterly ritual is about values + goal horizons, so it only makes
  // sense once those exist; otherwise fall through to the weekly prompt.
  const showQuarterly = cadence.quarterlyDue && (valueCount > 0 || goalCount > 0);
  const showWeekly = cadence.weeklyDue;

  if (!hydrated || !hasHistory || (!showQuarterly && !showWeekly)) return null;

  const quarterly = showQuarterly;
  const title = quarterly ? `A new quarter — ${cadence.quarterLabel}` : 'Your week in review';
  const subtitle = quarterly
    ? 'Revisit your values and reset your goal horizons.'
    : `${cadence.weekRangeLabel} · See your patterns and reset.`;
  const icon: keyof typeof Ionicons.glyphMap = quarterly ? 'compass-outline' : 'leaf-outline';

  function dismiss() {
    // Snooze this cycle only — re-arms next week / quarter.
    if (quarterly) markQuarterlyReviewed();
    else markWeeklyReviewed();
  }

  return (
    <Card padding={18} style={styles.wrap}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name={icon} size={19} color={theme.colors.accentDeep} />
        </View>
        <View style={styles.headText}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="caption" color="textMuted">
            {subtitle}
          </Text>
        </View>
        <IconButton
          icon="close"
          tone="soft"
          size={16}
          accessibilityLabel="Dismiss review reminder"
          onPress={dismiss}
        />
      </View>

      <Button
        label={quarterly ? 'Review the quarter' : 'Review your week'}
        icon="arrow-forward"
        size="md"
        onPress={onOpenReview}
      />
      {quarterly && (
        <Button
          label="Revisit your values"
          icon="compass-outline"
          variant="ghost"
          size="sm"
          onPress={onRevisitValues}
          style={styles.secondary}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.xl, gap: spacing['md+'] },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headText: { flex: 1, gap: spacing['2xs'] },
  secondary: { marginTop: spacing['2xs'] },
});
