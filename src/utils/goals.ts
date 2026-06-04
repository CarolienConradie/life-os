import type { Goal, Habit, Task } from '@/types';
import { completionRate } from './streak';

/**
 * Goal progress is a blend of every connected signal that exists:
 *   • milestone completion
 *   • linked task completion
 *   • linked habit consistency (last 14 days)
 * The overall figure is the mean of whichever signals are present, so a goal
 * tracked purely by milestones, purely by linked work, or both all read fairly.
 * A goal marked complete always reads 100%.
 */

export interface GoalProgress {
  overall: number; // 0–1
  milestones: number | null;
  tasks: number | null;
  habits: number | null;
  hasSignals: boolean;
}

function mean(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

export function milestoneProgress(goal: Goal): number | null {
  if (goal.milestones.length === 0) return null;
  return goal.milestones.filter((m) => m.completed).length / goal.milestones.length;
}

export function goalProgress(goal: Goal, tasks: Task[], habits: Habit[]): GoalProgress {
  const milestones = milestoneProgress(goal);

  const linkedTasks = tasks.filter((t) => goal.linkedTaskIds.includes(t.id));
  const tasksRatio = linkedTasks.length
    ? linkedTasks.filter((t) => t.completed).length / linkedTasks.length
    : null;

  const linkedHabits = habits.filter((h) => goal.linkedHabitIds.includes(h.id));
  const habitsRatio = linkedHabits.length
    ? mean(linkedHabits.map((h) => completionRate(h, 14)))
    : null;

  const signals = [milestones, tasksRatio, habitsRatio].filter((v): v is number => v != null);
  const overall = goal.status === 'completed' ? 1 : signals.length ? mean(signals) : 0;

  return { overall, milestones, tasks: tasksRatio, habits: habitsRatio, hasSignals: signals.length > 0 };
}

export function nextMilestone(goal: Goal): Goal['milestones'][number] | null {
  return goal.milestones.find((m) => !m.completed) ?? null;
}
