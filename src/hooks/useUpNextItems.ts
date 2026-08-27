import type { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';

import type { UpNextItem } from '@/components/UpNextCard';
import type { Theme } from '@/constants/theme';
import { useHabitsStore } from '@/store/habitsStore';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectTodayReflection, useReflectionStore } from '@/store/reflectionStore';
import { selectDueOrOverdue, useTasksStore } from '@/store/tasksStore';
import type { Habit, Task } from '@/types';
import { daysBetween, isHabitDueOn, isPeriodComplete, skipOn, todayISO } from '@/utils';

export type TimePhase = 'morning' | 'daytime' | 'evening';

interface UpNextConfig {
  phase: TimePhase;
  theme: Theme;
  onOpenMorning: () => void;
  onOpenReflection: () => void;
  onOpenTask: (task: Task) => void;
  onCompleteTask: (task: Task) => void;
  onOpenHabit: (habit: Habit) => void;
  onCompleteHabit: (habit: Habit) => void;
  onSkipHabit: (habit: Habit) => void;
}

/**
 * Ranks and returns the prioritised action queue that powers the Dashboard's
 * "Up next" section. Extracted from DashboardScreen so the ranking logic is
 * testable in isolation and the screen stays readable.
 *
 * Order:  overdue tasks → morning ritual → tasks due today → active habits →
 *         evening reflection.
 *
 * Overdue leads the queue unconditionally. Previously due-today and overdue
 * tasks were one list sorted by priority alone, so a high-priority task due
 * today outranked something a week late — which is precisely backwards for a
 * queue whose job is "what needs attention first".
 */
export function useUpNextItems(config: UpNextConfig): UpNextItem[] {
  const {
    phase,
    theme,
    onOpenMorning,
    onOpenReflection,
    onOpenTask,
    onCompleteTask,
    onOpenHabit,
    onCompleteHabit,
    onSkipHabit,
  } = config;

  const dueOrOverdue = useTasksStore(selectDueOrOverdue);
  const habits = useHabitsStore((s) => s.habits);
  const morningDone = useMorningStore(selectTodayMorning);
  const reflectionDone = useReflectionStore(selectTodayReflection);

  return useMemo((): UpNextItem[] => {
    const items: UpNextItem[] = [];
    const today = todayISO();

    const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };
    const byPriority = (a: Task, b: Task) =>
      (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3);

    /** Days past due. Positive means overdue; 0 or less means due today or later. */
    const overdueDaysFor = (task: Task) => (task.dueDate ? daysBetween(task.dueDate, today) : 0);

    const open = dueOrOverdue.filter((t) => !t.completed);
    const overdue = open
      .filter((t) => overdueDaysFor(t) > 0)
      // Longest-overdue first, then priority. Age leads because it is the thing
      // that makes an overdue task worse the longer it is ignored.
      .sort((a, b) => overdueDaysFor(b) - overdueDaysFor(a) || byPriority(a, b));
    const dueToday = open.filter((t) => overdueDaysFor(t) <= 0).sort(byPriority);

    const pushTask = (task: Task) => {
      const overdueDays = overdueDaysFor(task);
      const isOverdue = overdueDays > 0;
      const parts: string[] = [];
      if (isOverdue) {
        parts.push(overdueDays === 1 ? 'Overdue by 1 day' : `Overdue by ${overdueDays} days`);
      }
      if (task.priority === 'high') parts.push('High priority');
      items.push({
        id: `task-${task.id}`,
        type: 'task',
        title: task.title,
        subtitle: parts.length > 0 ? parts.join(' · ') : undefined,
        icon: isOverdue ? 'alert-circle-outline' : 'checkmark-circle-outline',
        color: isOverdue || task.priority === 'high' ? theme.colors.danger : theme.colors.info,
        onPress: () => onOpenTask(task),
        onComplete: () => onCompleteTask(task),
      });
    };

    // Everything overdue, ahead of everything else.
    overdue.forEach(pushTask);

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

    dueToday.forEach(pushTask);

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

    return items;
  }, [
    morningDone,
    reflectionDone,
    phase,
    dueOrOverdue,
    habits,
    theme,
    onOpenMorning,
    onOpenReflection,
    onOpenTask,
    onCompleteTask,
    onOpenHabit,
    onCompleteHabit,
    onSkipHabit,
  ]);
}
