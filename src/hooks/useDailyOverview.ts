import { useMemo } from 'react';

import { useTasksStore } from '@/store/tasksStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useRoutinesStore, routineProgress } from '@/store/routinesStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useAuthStore } from '@/store/authStore';
import type { DailyOverview } from '@/types';
import { todayISO, isPeriodComplete } from '@/utils';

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
  const habitGoal = useAuthStore((s) => s.profile?.habitGoal ?? 3);

  return useMemo(() => {
    const today = todayISO();
    const activeHabits = habits.filter((h) => !h.archived);
    const habitsCompleted = activeHabits.filter((h) => isPeriodComplete(h, today)).length;
    const activeRoutines = routines.filter((r) => r.active);
    const routinesCompleted = activeRoutines.filter(
      (r) => r.steps.length > 0 && routineProgress(r) >= 1
    ).length;

    return {
      date: today,
      tasksDue: tasks.filter((t) => !t.completed && t.dueDate && t.dueDate <= today).length,
      tasksCompleted: tasks.filter((t) => t.completed && t.dueDate === today).length,
      habitsTarget: Math.max(habitGoal, activeHabits.length || habitGoal),
      habitsCompleted,
      routinesActive: activeRoutines.length,
      routinesCompleted,
      wellnessLoggedToday: checkIns.some((c) => c.date === today),
      reflectionLoggedToday: reflections.some((r) => r.date === today),
    };
  }, [tasks, habits, routines, checkIns, reflections, habitGoal]);
}
