import { useMemo } from 'react';

import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { routineProgress, useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useWellnessStore } from '@/store/wellnessStore';
import type { DailyOverview } from '@/types';
import { isPeriodComplete, todayISO } from '@/utils';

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
    const activeHabits = habits.filter((h) => !h.archived);
    const habitsCompleted = activeHabits.filter((h) => isPeriodComplete(h, today)).length;
    const activeRoutines = routines.filter((r) => r.active);
    const routinesCompleted = activeRoutines.filter(
      (r) => r.steps.length > 0 && routineProgress(r) >= 1,
    ).length;

    return {
      date: today,
      tasksDue: tasks.filter((t) => !t.completed && t.dueDate && t.dueDate <= today).length,
      tasksCompleted: tasks.filter((t) => t.completed && t.dueDate === today).length,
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
