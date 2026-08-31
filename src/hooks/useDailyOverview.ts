import { useMemo } from 'react';

import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { routineProgress, useRoutinesStore } from '@/store/routinesStore';
import { isCompletedToday, useTasksStore } from '@/store/tasksStore';
import { useWellnessStore } from '@/store/wellnessStore';
import type { DailyOverview } from '@/types';
import { isPeriodComplete, skipOn, todayISO } from '@/utils';

/**
 * Single derived snapshot of "today" used by the dashboard. Recomputes from the
 * source stores whenever any of them change, so the overview stays live.
 */
export function useDailyOverview(): DailyOverview {
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const routines = useRoutinesStore((s) => s.routines);
  const checkIns = useWellnessStore((s) => s.checkIns);
  const reflections = useReflectionStore((s) => s.reflections);

  return useMemo(() => {
    const today = todayISO();
    // A skipped habit is *handled*, not outstanding — so it leaves both halves
    // of the count, the way Up next and the habits card already treat it.
    // Counting it in the denominator alone made skipping look like falling
    // behind: the ring dropped and "9/25" stayed 25, which is the opposite of
    // what the escape hatch is for.
    const activeHabits = habits.filter((h) => !h.archived && !skipOn(h, today));
    const habitsCompleted = activeHabits.filter((h) => isPeriodComplete(h, today)).length;
    const activeRoutines = routines.filter((r) => r.active);
    const routinesCompleted = activeRoutines.filter(
      (r) => r.steps.length > 0 && routineProgress(r) >= 1,
    ).length;

    return {
      date: today,
      // Both counts go through `isCompletedToday`, the one definition of "done
      // today". The old `t.completed && t.dueDate === today` missed every
      // recurring task: those never set `completed` (they log an occurrence and
      // roll the due date forward), so finishing three tasks could still read
      // "1 done". It also dropped a task completed today that had been due
      // earlier.
      tasksDue: tasks.filter(
        (t) => !t.completed && !isCompletedToday(t) && t.dueDate && t.dueDate <= today,
      ).length,
      tasksCompleted: tasks.filter((t) => isCompletedToday(t)).length,
      // The number of habits you actually track — not the onboarding goal, so
      // an empty habit list reads 0, never a phantom target.
      habitsTarget: activeHabits.length,
      habitsCompleted,
      routinesActive: activeRoutines.length,
      routinesCompleted,
      wellnessLoggedToday: checkIns.some((c) => c.date === today),
      reflectionLoggedToday: reflections.some((r) => r.date === today),
    };
  }, [tasks, habits, routines, checkIns, reflections]);
}
