import type { Task } from '@/types';

import { bucketTasksForDay, isTaskOpenOn, isTaskSetAsideOn, setAsideEntryOn } from './taskDay';

const base: Task = {
  id: 't1',
  userId: 'u1',
  title: 'Water the plants',
  category: 'personal',
  priority: 'medium',
  recurrence: 'weekly',
  completed: false,
  createdAt: '2026-08-01T09:00:00.000Z',
  updatedAt: '2026-08-01T09:00:00.000Z',
} as unknown as Task;

describe('set aside', () => {
  it('finds a skip logged under the day it was decided, not the occurrence', () => {
    // The occurrence was due last Tuesday and went unhandled; it was skipped
    // today, which rolled the series forward past it.
    const task: Task = {
      ...base,
      dueDate: '2026-09-08',
      completionLog: [
        { date: '2026-09-01', status: 'skipped', completedAt: '2026-09-02T08:15:00.000Z' },
      ],
    };
    expect(isTaskSetAsideOn(task, '2026-09-02')).toBe(true);
    // The row points at the occurrence it settled, not at today.
    expect(setAsideEntryOn(task, '2026-09-02')?.date).toBe('2026-09-01');
    // And it is not still asking to be done.
    expect(isTaskOpenOn(task, '2026-09-02')).toBe(false);
    expect(bucketTasksForDay([task], '2026-09-02').skipped).toHaveLength(1);
  });

  it('still counts a skip on the occurrence’s own day', () => {
    const task: Task = {
      ...base,
      dueDate: '2026-09-09',
      completionLog: [
        { date: '2026-09-02', status: 'skipped', completedAt: '2026-09-02T08:15:00.000Z' },
      ],
    };
    expect(isTaskSetAsideOn(task, '2026-09-02')).toBe(true);
  });

  it('leaves a future occurrence skipped in advance on its own day', () => {
    // Decided today, but the occurrence belongs to next week — it is not part
    // of today's list, and claiming it would make today look busier than it was.
    const task: Task = {
      ...base,
      dueDate: '2026-09-16',
      completionLog: [
        { date: '2026-09-09', status: 'skipped', completedAt: '2026-09-02T08:15:00.000Z' },
      ],
    };
    expect(isTaskSetAsideOn(task, '2026-09-02')).toBe(false);
    expect(isTaskSetAsideOn(task, '2026-09-09')).toBe(true);
  });

  it('counts an owned miss the same way', () => {
    const task: Task = {
      ...base,
      dueDate: '2026-09-08',
      completionLog: [
        { date: '2026-09-01', status: 'missed', completedAt: '2026-09-02T08:15:00.000Z' },
      ],
    };
    expect(isTaskSetAsideOn(task, '2026-09-02')).toBe(true);
  });

  it('says nothing about a day with no decision on it', () => {
    const task: Task = { ...base, dueDate: '2026-09-02' };
    expect(isTaskSetAsideOn(task, '2026-09-02')).toBe(false);
    expect(bucketTasksForDay([task], '2026-09-02').open).toHaveLength(1);
  });
});
