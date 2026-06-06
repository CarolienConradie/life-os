import { useMemo } from 'react';

import { useTasksStore } from '@/store/tasksStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useGoalsStore } from '@/store/goalsStore';
import { goalChildren, goalProgress, rolledUpProgress, type GoalProgress } from '@/utils/goals';
import type { Goal } from '@/types';

/** Computes a goal's blended progress from milestones + linked tasks/habits. */
export function useGoalProgress(goal: Goal): GoalProgress {
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  return useMemo(() => goalProgress(goal, tasks, habits), [goal, tasks, habits]);
}

export interface GoalRollup {
  /** Progress including the goals that ladder up into this one. */
  overall: number;
  /** This goal's own progress (milestones + linked work), ignoring children. */
  direct: GoalProgress;
  /** Direct children with their own rolled-up progress. */
  children: { goal: Goal; overall: number }[];
  childCount: number;
}

/**
 * A goal's progress *with* its sub-goals rolled in, plus the child breakdown for
 * display. Most goals have no children, so `overall` simply equals `direct`.
 */
export function useGoalRollup(goal: Goal): GoalRollup {
  const goals = useGoalsStore((s) => s.goals);
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  return useMemo(() => {
    const direct = goalProgress(goal, tasks, habits);
    const kids = goalChildren(goal.id, goals);
    const children = kids.map((c) => ({ goal: c, overall: rolledUpProgress(c, goals, tasks, habits) }));
    const overall = rolledUpProgress(goal, goals, tasks, habits);
    return { overall, direct, children, childCount: kids.length };
  }, [goal, goals, tasks, habits]);
}
