import { useMemo } from 'react';

import { useTasksStore } from '@/store/tasksStore';
import { useHabitsStore } from '@/store/habitsStore';
import { goalProgress, type GoalProgress } from '@/utils/goals';
import type { Goal } from '@/types';

/** Computes a goal's blended progress from milestones + linked tasks/habits. */
export function useGoalProgress(goal: Goal): GoalProgress {
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  return useMemo(() => goalProgress(goal, tasks, habits), [goal, tasks, habits]);
}
