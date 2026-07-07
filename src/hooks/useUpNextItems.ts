import { useMemo } from 'react';
import type { Ionicons } from '@expo/vector-icons';

import type { UpNextItem } from '@/components/UpNextCard';
import { useHabitsStore } from '@/store/habitsStore';
import { useMedicationStore, selectTodayPendingDoses } from '@/store/medicationStore';
import { useMorningStore, selectTodayMorning } from '@/store/morningStore';
import { useReflectionStore, selectTodayReflection } from '@/store/reflectionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { selectDueOrOverdue, useTasksStore } from '@/store/tasksStore';
import type { Habit, Task } from '@/types';
import { isHabitDueOn, isPeriodComplete, reviewCadence, skipOn, todayISO } from '@/utils';
import type { Theme } from '@/constants/theme';

export type TimePhase = 'morning' | 'daytime' | 'evening';

interface UpNextConfig {
  phase: TimePhase;
  theme: Theme;
  onOpenMorning: () => void;
  onOpenMedication: () => void;
  onOpenReflection: () => void;
  onOpenTask: (task: Task) => void;
  onCompleteTask: (task: Task) => void;
  onOpenHabit: (habit: Habit) => void;
  onCompleteHabit: (habit: Habit) => void;
  onSkipHabit: (habit: Habit) => void;
  onCompleteMedication: (medicationId: string, time: string) => void;
  onOpenReview: () => void;
}

/**
 * Ranks and returns the prioritised action queue that powers the Dashboard's
 * "Up next" section. Extracted from DashboardScreen so the ranking logic is
 * testable in isolation and the screen stays readable.
 *
 * Order:  morning ritual → medications due within 30 min → overdue tasks
 *         (priority-sorted) → active habits → evening reflection.
 */
export function useUpNextItems(config: UpNextConfig): UpNextItem[] {
  const {
    phase,
    theme,
    onOpenMorning,
    onOpenMedication,
    onOpenReflection,
    onOpenTask,
    onCompleteTask,
    onOpenHabit,
    onCompleteHabit,
    onSkipHabit,
    onCompleteMedication,
    onOpenReview,
  } = config;

  const dueOrOverdue = useTasksStore(selectDueOrOverdue);
  const habits = useHabitsStore((s) => s.habits);
  const morningDone = useMorningStore(selectTodayMorning);
  const reflectionDone = useReflectionStore(selectTodayReflection);
  const pendingDoses = useMedicationStore(selectTodayPendingDoses);
  const enabledModules = useSettingsStore((s) => s.enabledModules);
  const lastWeeklyReviewAt = useSettingsStore((s) => s.lastWeeklyReviewAt);
  const lastQuarterlyReviewAt = useSettingsStore((s) => s.lastQuarterlyReviewAt);
  const weeklyReviewDay = useSettingsStore((s) => s.weeklyReviewDay);
  const reviewSnoozedUntil = useSettingsStore((s) => s.reviewSnoozedUntil);

  return useMemo((): UpNextItem[] => {
    const items: UpNextItem[] = [];
    const today = todayISO();

    if (!morningDone && phase === 'morning') {
      items.push({
        id: 'morning-ritual',
        type: 'morning',
        title: 'Start your morning',
        subtitle: 'Gratitude, affirmations & intention',
        icon: 'partly-sunny-outline',
        color: theme.colors.accent,
        onPress: onOpenMorning,
      });
    }

    if (enabledModules.includes('medication')) {
      const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
      const due = pendingDoses.filter((p) => {
        const [h, m] = p.time.split(':').map(Number);
        return (h ?? 0) * 60 + (m ?? 0) <= nowMinutes + 30;
      });
      for (const dose of due) {
        items.push({
          id: `med-${dose.medication.id}-${dose.time}`,
          type: 'medication',
          title: dose.medication.name,
          subtitle: `${dose.time} · ${dose.medication.dosage}`,
          icon: 'medical-outline',
          color: theme.colors.info,
          onPress: onOpenMedication,
          onComplete: () => onCompleteMedication(dose.medication.id, dose.time),
        });
      }
    }

    const overdue = dueOrOverdue
      .filter((t) => !t.completed)
      .sort((a, b) => {
        const prio: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };
        return (prio[a.priority] ?? 3) - (prio[b.priority] ?? 3);
      });
    for (const task of overdue) {
      items.push({
        id: `task-${task.id}`,
        type: 'task',
        title: task.title,
        subtitle: task.priority === 'high' ? 'High priority' : undefined,
        icon: 'checkmark-circle-outline',
        color: task.priority === 'high' ? theme.colors.danger : theme.colors.info,
        onPress: () => onOpenTask(task),
        onComplete: () => onCompleteTask(task),
      });
    }

    // Exclude archived (paused) habits and any habit the user has already
    // logged as skipped for today — they shouldn't nag from Up Next.
    const activeHabits = habits.filter(
      (h) => !h.archived && isHabitDueOn(h, today) && !skipOn(h, today),
    );
    const incompleteHabits = activeHabits
      .filter((h) => !isPeriodComplete(h, today))
      .sort((a, b) => b.completedDates.length - a.completedDates.length);
    for (const habit of incompleteHabits) {
      items.push({
        id: `habit-${habit.id}`,
        type: 'habit',
        title: habit.name,
        subtitle: `${habit.completedDates.filter((d) => d === today).length}/${habit.targetPerPeriod} today`,
        icon: (habit.icon || 'repeat-outline') as keyof typeof Ionicons.glyphMap,
        color: habit.color || theme.colors.accent,
        onPress: () => onOpenHabit(habit),
        onComplete: () => onCompleteHabit(habit),
        onSkip: () => onSkipHabit(habit),
      });
    }

    if (phase === 'evening' && !reflectionDone) {
      items.push({
        id: 'evening-reflection',
        type: 'evening',
        title: 'Close your day',
        subtitle: 'Reflect on how today went',
        icon: 'moon-outline',
        color: theme.colors.warning,
        onPress: onOpenReflection,
      });
    }

    // Low-priority tail: surface a review nudge inside the same queue instead
    // of on a separate suggestions section (redesign §7 · "one list").
    const reviewSnoozed = reviewSnoozedUntil ? reviewSnoozedUntil >= today : false;
    if (!reviewSnoozed) {
      const cadence = reviewCadence({
        lastWeeklyReviewAt,
        lastQuarterlyReviewAt,
        weeklyReviewDay,
      });
      if (cadence.quarterlyDue || cadence.weeklyDue) {
        items.push({
          id: 'review-due',
          type: 'evening',
          title: cadence.quarterlyDue ? 'Quarterly review is ready' : 'Weekly review is ready',
          subtitle: 'A few quiet minutes to look back',
          icon: 'compass-outline',
          color: theme.colors.accent,
          onPress: onOpenReview,
        });
      }
    }

    return items;
  }, [
    morningDone,
    reflectionDone,
    phase,
    dueOrOverdue,
    habits,
    theme,
    enabledModules,
    pendingDoses,
    lastWeeklyReviewAt,
    lastQuarterlyReviewAt,
    weeklyReviewDay,
    reviewSnoozedUntil,
    onOpenMorning,
    onOpenMedication,
    onOpenReflection,
    onOpenTask,
    onCompleteTask,
    onOpenHabit,
    onCompleteHabit,
    onSkipHabit,
    onCompleteMedication,
    onOpenReview,
  ]);
}
