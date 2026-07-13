import type { Task } from '@/types';

import { addDays, todayISO } from './date';
import { type AnalyticsInput, weeklyReview } from './insights';

function taskDoneOn(dateISO: string, id = `t_${dateISO}`): Task {
  return {
    id,
    userId: 'local',
    title: 'x',
    description: undefined,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    dueDate: dateISO,
    dueTime: undefined,
    reminderEnabled: undefined,
    recurrenceDays: undefined,
    completed: true,
    completedAt: `${dateISO}T12:00:00.000Z`,
    createdAt: `${dateISO}T00:00:00.000Z`,
    updatedAt: `${dateISO}T12:00:00.000Z`,
  } as Task;
}

function emptyInput(): AnalyticsInput {
  return { morning: [], checkIns: [], tasks: [], habits: [], reflections: [] };
}

describe('weeklyReview — task trends and deltas', () => {
  it('sums tasksCompleted from the last 7 days only', () => {
    const today = todayISO();
    const tasks: Task[] = [
      taskDoneOn(today, 'a'),
      taskDoneOn(addDays(today, -3), 'b'),
      taskDoneOn(addDays(today, -6), 'c'),
      // Outside the last-7 window — must be counted as prior.
      taskDoneOn(addDays(today, -8), 'd'),
    ];
    const w = weeklyReview({ ...emptyInput(), tasks });
    expect(w.tasksCompleted).toBe(3);
    expect(w.tasksCompletedPrior).toBe(1);
    expect(w.tasksDelta).toBe(2);
  });

  it('emits a 7-length tasksTrend aligned oldest → newest', () => {
    const today = todayISO();
    const tasks: Task[] = [taskDoneOn(today), taskDoneOn(addDays(today, -1))];
    const w = weeklyReview({ ...emptyInput(), tasks });
    expect(w.tasksTrend).toHaveLength(7);
    // Newest at index 6 (today), next at index 5 (yesterday).
    expect(w.tasksTrend[6]).toBe(1);
    expect(w.tasksTrend[5]).toBe(1);
    expect(w.tasksTrend[0]).toBe(0);
  });

  it('reports zero counts + zero delta with no data', () => {
    const w = weeklyReview(emptyInput());
    expect(w.tasksCompleted).toBe(0);
    expect(w.tasksCompletedPrior).toBe(0);
    expect(w.tasksDelta).toBe(0);
    expect(w.tasksTrend.every((v) => v === 0)).toBe(true);
  });

  it('habitsTrend is 7-length; habit deltas are null when no active habits', () => {
    const w = weeklyReview(emptyInput());
    expect(w.habitsTrend).toHaveLength(7);
    expect(w.habitsTrend.every((v) => v === null)).toBe(true);
    expect(w.habitConsistency).toBeNull();
    expect(w.habitConsistencyPrior).toBeNull();
    expect(w.habitConsistencyDelta).toBeNull();
  });
});
