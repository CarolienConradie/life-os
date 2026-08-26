import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { FadeInView } from '@/components/FadeInView';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useValuesStore } from '@/store/valuesStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { addDays, reviewCadence, todayISO } from '@/utils';

export type SetupTarget =
  'values' | 'habits' | 'tasks' | 'routines' | 'morning' | 'wellness' | 'goals';

interface Nudge {
  id: string;
  kind: 'review-quarterly' | 'review-weekly' | 'getting-started';
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  onDismiss: () => void;
  onSnooze: () => void;
}

interface NudgeTrayProps {
  onOpenReview: () => void;
  onRevisitValues: () => void;
  onNavigateSetup: (t: SetupTarget) => void;
}

/**
 * Compact, dismissible suggestions panel. Lives behind a small bell affordance
 * so the dashboard stays calm — expands on tap to show actionable nudges
 * (review reminders, setup steps). Each item can be dismissed for good or
 * snoozed for a few days, and forever-dismissed items can be restored.
 */
export function NudgeTray({ onOpenReview, onRevisitValues, onNavigateSetup }: NudgeTrayProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  // Settings
  const hydrated = useSettingsStore((s) => s.hydrated);
  const lastWeeklyReviewAt = useSettingsStore((s) => s.lastWeeklyReviewAt);
  const lastQuarterlyReviewAt = useSettingsStore((s) => s.lastQuarterlyReviewAt);
  const weeklyReviewDay = useSettingsStore((s) => s.weeklyReviewDay);
  const reviewSnoozedUntil = useSettingsStore((s) => s.reviewSnoozedUntil);
  const gettingStartedDismissed = useSettingsStore((s) => s.gettingStartedDismissed);
  const gettingStartedSnoozedUntil = useSettingsStore((s) => s.gettingStartedSnoozedUntil);
  const markWeeklyReviewed = useSettingsStore((s) => s.markWeeklyReviewed);
  const markQuarterlyReviewed = useSettingsStore((s) => s.markQuarterlyReviewed);
  const setSetting = useSettingsStore((s) => s.set);

  // Data presence
  const habitCount = useHabitsStore((s) => s.habits.length);
  const taskCount = useTasksStore((s) => s.tasks.length);
  const routineCount = useRoutinesStore((s) => s.routines.length);
  const morningCount = useMorningStore((s) => s.entries.length);
  const checkInCount = useWellnessStore((s) => s.checkIns.length);
  const goalCount = useGoalsStore((s) => s.goals.length);
  const valueCount = useValuesStore((s) => s.values.length);
  const reflectionCount = useReflectionStore((s) => s.reflections.length);

  const today = todayISO();
  const reviewSnoozed = reviewSnoozedUntil ? reviewSnoozedUntil >= today : false;
  const gsSnoozed = gettingStartedSnoozedUntil ? gettingStartedSnoozedUntil >= today : false;

  const cadence = reviewCadence({ lastWeeklyReviewAt, lastQuarterlyReviewAt, weeklyReviewDay });
  const hasHistory = habitCount > 0 || goalCount > 0 || reflectionCount > 0 || checkInCount > 0;
  const showQuarterly =
    !reviewSnoozed && cadence.quarterlyDue && (valueCount > 0 || goalCount > 0) && hasHistory;
  const showWeekly = !reviewSnoozed && cadence.weeklyDue && hasHistory && !showQuarterly;

  // Getting started — show until all major modules touched
  const setupTotal = 7;
  const setupDone =
    (valueCount > 0 ? 1 : 0) +
    (habitCount > 0 ? 1 : 0) +
    (taskCount > 0 ? 1 : 0) +
    (morningCount > 0 ? 1 : 0) +
    (checkInCount > 0 ? 1 : 0) +
    (routineCount > 0 ? 1 : 0) +
    (goalCount > 0 ? 1 : 0);
  const allSetupDone = setupDone === setupTotal;
  const showGettingStarted = !gettingStartedDismissed && !gsSnoozed && !allSetupDone;

  if (!hydrated) return null;

  function snoozeReview() {
    setSetting({ reviewSnoozedUntil: addDays(today, 3) });
  }

  function snoozeGettingStarted() {
    setSetting({ gettingStartedSnoozedUntil: addDays(today, 7) });
  }

  const nudges: Nudge[] = [];

  if (showQuarterly) {
    nudges.push({
      id: 'review-q',
      kind: 'review-quarterly',
      icon: 'compass-outline',
      title: `A new quarter — ${cadence.quarterLabel}`,
      subtitle: 'Revisit your values and reset goal horizons.',
      primaryLabel: 'Review the quarter',
      onPrimary: () => {
        setOpen(false);
        onOpenReview();
      },
      secondaryLabel: 'Revisit values',
      onSecondary: () => {
        setOpen(false);
        onRevisitValues();
      },
      onDismiss: markQuarterlyReviewed,
      onSnooze: snoozeReview,
    });
  } else if (showWeekly) {
    nudges.push({
      id: 'review-w',
      kind: 'review-weekly',
      icon: 'leaf-outline',
      title: 'Your week in review',
      subtitle: `${cadence.weekRangeLabel} · See your patterns.`,
      primaryLabel: 'Review your week',
      onPrimary: () => {
        setOpen(false);
        onOpenReview();
      },
      onDismiss: markWeeklyReviewed,
      onSnooze: snoozeReview,
    });
  }

  if (showGettingStarted) {
    const nextStep = getNextSetupStep({
      hasValues: valueCount > 0,
      hasHabits: habitCount > 0,
      hasTasks: taskCount > 0,
      hasMorning: morningCount > 0,
      hasCheckin: checkInCount > 0,
      hasRoutines: routineCount > 0,
      hasGoals: goalCount > 0,
    });
    if (nextStep) {
      nudges.push({
        id: 'getting-started',
        kind: 'getting-started',
        icon: 'sparkles-outline',
        title: `Getting started · ${setupDone}/${setupTotal}`,
        subtitle: `Next: ${nextStep.label}`,
        primaryLabel: nextStep.action,
        onPrimary: () => {
          setOpen(false);
          onNavigateSetup(nextStep.target);
        },
        onDismiss: () => setSetting({ gettingStartedDismissed: true }),
        onSnooze: snoozeGettingStarted,
      });
    }
  }

  const count = nudges.length;
  const hasDismissedItems = gettingStartedDismissed || reviewSnoozed || gsSnoozed;

  // Nothing to show + nothing to restore = hide entirely
  if (count === 0 && !hasDismissedItems) return null;

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        style={({ pressed }) => [
          styles.trigger,
          {
            backgroundColor: open ? theme.colors.accentSoft : theme.colors.surfaceMuted,
            borderColor: open ? theme.colors.accent + '55' : theme.colors.border,
          },
          pressed && { opacity: 0.85 },
        ]}
        accessibilityLabel="Suggestions"
      >
        <View
          style={[
            styles.triggerIcon,
            {
              backgroundColor: count > 0 ? theme.colors.accent + '22' : 'transparent',
            },
          ]}
        >
          <Ionicons
            name={open ? 'notifications' : 'notifications-outline'}
            size={14}
            color={count > 0 ? theme.colors.accentDeep : theme.colors.textMuted}
          />
        </View>
        <Text
          variant="caption"
          color={count > 0 ? 'accentDeep' : 'textMuted'}
          style={styles.triggerLabel}
        >
          {count === 0 ? 'No suggestions' : count === 1 ? '1 suggestion' : `${count} suggestions`}
        </Text>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={theme.colors.textMuted}
          style={styles.triggerChevron}
        />
      </Pressable>

      {open && (
        <FadeInView style={styles.panel}>
          {nudges.length === 0 && (
            <Card padding={16}>
              <View style={styles.emptyRow}>
                <Ionicons name="checkmark-circle-outline" size={20} color={theme.colors.success} />
                <Text variant="body" color="textMuted">
                  Nothing pending. You're all caught up.
                </Text>
              </View>
            </Card>
          )}

          {nudges.map((nudge) => (
            <NudgeItem key={nudge.id} nudge={nudge} />
          ))}

          {hasDismissedItems && (
            <Pressable
              onPress={() => {
                setSetting({
                  gettingStartedDismissed: false,
                  reviewSnoozedUntil: undefined,
                  gettingStartedSnoozedUntil: undefined,
                });
              }}
              style={({ pressed }) => [styles.restoreRow, pressed && { opacity: 0.6 }]}
            >
              <Ionicons name="refresh-outline" size={14} color={theme.colors.textMuted} />
              <Text variant="caption" color="textMuted">
                Restore dismissed suggestions
              </Text>
            </Pressable>
          )}
        </FadeInView>
      )}
    </View>
  );
}

function NudgeItem({ nudge }: { nudge: Nudge }) {
  const theme = useTheme();
  return (
    <Card padding={14} style={styles.nudgeCard}>
      <View style={styles.nudgeHeader}>
        <View style={[styles.nudgeIcon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name={nudge.icon} size={16} color={theme.colors.accentDeep} />
        </View>
        <View style={styles.nudgeText}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {nudge.title}
          </Text>
          <Text variant="caption" color="textMuted" numberOfLines={2}>
            {nudge.subtitle}
          </Text>
        </View>
      </View>

      <View style={styles.nudgeActions}>
        <Button
          label={nudge.primaryLabel}
          size="sm"
          icon="arrow-forward"
          onPress={nudge.onPrimary}
          style={{ flex: 1 }}
        />
        {nudge.secondaryLabel && nudge.onSecondary && (
          <Button
            label={nudge.secondaryLabel}
            size="sm"
            variant="ghost"
            onPress={nudge.onSecondary}
          />
        )}
      </View>

      <View style={styles.nudgeFooter}>
        <Pressable onPress={nudge.onSnooze} hitSlop={8} style={styles.linkBtn}>
          <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
          <Text variant="caption" color="textMuted">
            Snooze
          </Text>
        </Pressable>
        <Pressable onPress={nudge.onDismiss} hitSlop={8} style={styles.linkBtn}>
          <Ionicons name="close-outline" size={12} color={theme.colors.textMuted} />
          <Text variant="caption" color="textMuted">
            Dismiss
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

function getNextSetupStep(have: {
  hasValues: boolean;
  hasHabits: boolean;
  hasTasks: boolean;
  hasMorning: boolean;
  hasCheckin: boolean;
  hasRoutines: boolean;
  hasGoals: boolean;
}): { label: string; action: string; target: SetupTarget } | null {
  if (!have.hasValues) return { label: 'Define your values', action: 'Start', target: 'values' };
  if (!have.hasHabits) return { label: 'Create a habit', action: 'Add habit', target: 'habits' };
  if (!have.hasTasks) return { label: 'Capture a task', action: 'Add task', target: 'tasks' };
  if (!have.hasMorning) return { label: 'Morning mindset', action: 'Try it', target: 'morning' };
  if (!have.hasCheckin)
    return { label: 'Log how you feel', action: 'Check in', target: 'wellness' };
  if (!have.hasRoutines) return { label: 'Build a routine', action: 'Build', target: 'routines' };
  if (!have.hasGoals) return { label: 'Set a goal', action: 'Add goal', target: 'goals' };
  return null;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingLeft: spacing['xs+'],
    paddingRight: spacing['md+'],
    paddingVertical: spacing['xs+'],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
  },
  triggerIcon: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  triggerLabel: {
    fontWeight: '600',
    fontSize: 12.5,
    letterSpacing: 0.1,
  },
  triggerChevron: {
    marginLeft: -2,
  },
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: { gap: spacing['sm+'], marginTop: spacing.xs },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  nudgeCard: { gap: spacing.md },
  nudgeHeader: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  nudgeIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudgeText: { flex: 1, gap: spacing['2xs'] },
  nudgeActions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  nudgeFooter: {
    flexDirection: 'row',
    gap: spacing.lg,
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,0,0,0.05)',
    marginTop: spacing['2xs'],
    paddingHorizontal: spacing.xs,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  restoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    alignSelf: 'center',
  },
});
