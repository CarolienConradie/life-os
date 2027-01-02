import { useMemo } from 'react';

import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { DailyOverview } from '@/types';
import {
  bucketTasksForDay,
  dayCount,
  habitsForDay,
  routineDayState,
  tallyRoutineDays,
} from '@/utils';

/**
 * Single derived snapshot of "today" used by the dashboard. Recomputes from the
 * source stores whenever any of them change, so the overview stays live, and
 * when the day changes, which none of them do at midnight: keyed on the stores
 * alone, "Today at a glance" went on showing yesterday's numbers all morning.
 */
export function useDailyOverview(): DailyOverview {
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const routines = useRoutinesStore(selectActiveRoutines);
  const reflections = useReflectionStore((s) => s.reflections);
  const today = useToday();

  return useMemo(() => {
    // The count Up next and the Habits tab read, so the three cannot disagree:
    // scheduled today, and a skipped habit in neither half, because it is
    // handled, not outstanding. This used to filter inline, which was a second
    // definition of "today's habits" and counted one that starts tomorrow.
    const habitCount = dayCount(habitsForDay(habits, today));
    // Tasks come from the same buckets the Tasks tab reads, so the two cannot
    // disagree. This used to filter inline, `!completed && !isCompletedToday
    // && dueDate <= today`, which was a fourth definition of "today's list"
    // and counted a task set aside for today as still due.
    const { open, done } = bucketTasksForDay(tasks, today);
    // Routines due today, read the way every routine surface reads them. One
    // skipped, swapped out or stopped early leaves both halves, as a skipped
    // habit does; it used to count as completed, so a morning swapped for its
    // Plan B was reported as the day's one finished routine.
    const routineTally = tallyRoutineDays(
      routines
        .filter((r) => r.steps.length > 0)
        .map((r) => routineDayState(r, routines, today))
        .filter((d) => d.due),
    );

    return {
      date: today,
      // Skipped tasks are in neither half, the same rule the habits count
      // follows: a day you decided not to do something is
      // handled, not outstanding.
      tasksDue: open.length,
      tasksCompleted: done.length,
      // The number of habits you actually track, not the onboarding goal, so
      // an empty habit list reads 0, never a phantom target.
      habitsTarget: habitCount.of,
      habitsCompleted: habitCount.done,
      routinesActive: routineTally.counted,
      routinesCompleted: routineTally.done,
      reflectionLoggedToday: reflections.some((r) => r.date === today),
    };
  }, [tasks, habits, routines, reflections, today]);
}
