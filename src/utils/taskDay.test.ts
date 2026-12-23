import type { Task } from '@/types';

import {
  bucketTasksForDay,
  isTaskDoneOn,
  isTaskOpenOn,
  isTaskSetAsideOn,
  setAsideEntryOn,
} from './taskDay';

/** An instant at a local wall-clock time. A literal like `…T20:00:00.000Z` is a
 *  different local day east of UTC+4, so the fixture would change meaning with
 *  the zone the suite happens to run in. */
function local(date: string, hour: number, minute = 0): string {
  const d = new Date(`${date}T00:00:00`);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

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
        { date: '2026-09-01', status: 'skipped', completedAt: local('2026-09-02', 8, 15) },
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
        { date: '2026-09-02', status: 'skipped', completedAt: local('2026-09-02', 8, 15) },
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
        { date: '2026-09-09', status: 'skipped', completedAt: local('2026-09-02', 8, 15) },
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
        { date: '2026-09-01', status: 'missed', completedAt: local('2026-09-02', 8, 15) },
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

describe('a decision about an overdue occurrence', () => {
  // The daily case: yesterday's occurrence is settled today, which rolls the
  // series onto today. Today's occurrence has had no decision made about it.
  const daily = { ...base, recurrence: 'daily' as const, dueDate: '2026-09-02' };

  it('does not set today aside as well when the roll lands on today', () => {
    const task: Task = {
      ...daily,
      completionLog: [
        { date: '2026-09-01', status: 'skipped', completedAt: local('2026-09-02', 8, 15) },
      ],
    };
    expect(isTaskSetAsideOn(task, '2026-09-02')).toBe(false);
    expect(isTaskOpenOn(task, '2026-09-02')).toBe(true);
    expect(bucketTasksForDay([task], '2026-09-02').open).toHaveLength(1);
  });

  it('does not count catching one up as work done today', () => {
    const task: Task = {
      ...daily,
      completionLog: [
        { date: '2026-09-01', status: 'completed', completedAt: local('2026-09-02', 8, 15) },
      ],
    };
    // It counts for the day it was due...
    expect(isTaskDoneOn(task, '2026-09-01')).toBe(true);
    // ...and today's occurrence is still owed.
    expect(isTaskDoneOn(task, '2026-09-02')).toBe(false);
    expect(isTaskOpenOn(task, '2026-09-02')).toBe(true);
  });

  it('keeps a weekly skip visible on the day it was decided', () => {
    // Nothing new lands today, so the decision is all today holds of this task.
    const task: Task = {
      ...base,
      dueDate: '2026-09-08',
      completionLog: [
        { date: '2026-09-01', status: 'skipped', completedAt: local('2026-09-02', 8, 15) },
      ],
    };
    expect(isTaskSetAsideOn(task, '2026-09-02')).toBe(true);
  });
});

describe('done outranks set aside', () => {
  const daily = { ...base, recurrence: 'daily' as const };

  it('reads a task finished after skipping yesterday’s as done, not skipped', () => {
    // Skipped yesterday's at 08:15, which rolled onto today; finished today's
    // at noon, which rolled onto tomorrow. The skip was a decision made today,
    // but it was about yesterday — today's row is the finish.
    const task: Task = {
      ...daily,
      dueDate: '2026-09-03',
      completionLog: [
        { date: '2026-09-01', status: 'skipped', completedAt: local('2026-09-02', 8, 15) },
        { date: '2026-09-02', status: 'completed', completedAt: local('2026-09-02', 12) },
      ],
    };
    expect(isTaskDoneOn(task, '2026-09-02')).toBe(true);
    expect(setAsideEntryOn(task, '2026-09-02')).toBeUndefined();
    const buckets = bucketTasksForDay([task], '2026-09-02');
    expect(buckets.done).toHaveLength(1);
    expect(buckets.skipped).toHaveLength(0);
  });

  it('does not take the misses a catch-up wrote for a decision', () => {
    // A weekly task two weeks behind, ticked today: its own week completed, the
    // week after missed, both stamped the same moment by the same roll.
    const at = local('2026-09-16', 9);
    const task: Task = {
      ...base,
      dueDate: '2026-09-22',
      completionLog: [
        { date: '2026-09-01', status: 'completed', completedAt: at },
        { date: '2026-09-08', status: 'missed', completedAt: at },
        { date: '2026-09-15', status: 'missed', completedAt: at },
      ],
    };
    expect(isTaskSetAsideOn(task, '2026-09-16')).toBe(false);
    expect(bucketTasksForDay([task], '2026-09-16').skipped).toHaveLength(0);
  });

  it('still shows the skip that a catch-up skip wrote, not its misses', () => {
    const at = local('2026-09-16', 9);
    const task: Task = {
      ...base,
      dueDate: '2026-09-22',
      completionLog: [
        { date: '2026-09-08', status: 'missed', completedAt: at },
        { date: '2026-09-01', status: 'skipped', completedAt: at },
      ],
    };
    expect(setAsideEntryOn(task, '2026-09-16')?.date).toBe('2026-09-01');
  });
});

describe('done on a day', () => {
  it('files a one-off ticked late under the day it was due', () => {
    const task: Task = {
      ...base,
      recurrence: 'none',
      dueDate: '2026-09-01',
      completed: true,
      completedAt: local('2026-09-02', 20),
    };
    expect(isTaskDoneOn(task, '2026-09-01')).toBe(true);
    expect(isTaskDoneOn(task, '2026-09-02')).toBe(false);
    expect(bucketTasksForDay([task], '2026-09-02').done).toHaveLength(0);
  });

  it('counts a one-off due today, and an undated one, as done today', () => {
    const dueToday: Task = {
      ...base,
      recurrence: 'none',
      dueDate: '2026-09-02',
      completed: true,
      completedAt: local('2026-09-02', 20),
    };
    const undated: Task = {
      ...base,
      recurrence: 'none',
      dueDate: undefined,
      completed: true,
      completedAt: local('2026-09-02', 20),
    };
    expect(isTaskDoneOn(dueToday, '2026-09-02')).toBe(true);
    expect(isTaskDoneOn(undated, '2026-09-02')).toBe(true);
  });

  it('counts work done ahead of its day on the day it was actually done', () => {
    const task: Task = {
      ...base,
      recurrence: 'none',
      dueDate: '2026-09-05',
      completed: true,
      completedAt: local('2026-09-02', 20),
    };
    expect(isTaskDoneOn(task, '2026-09-02')).toBe(true);
  });
});

describe('the day’s buckets', () => {
  const TODAY = '2026-09-02';
  const ids = (tasks: Task[]) => {
    const { open, skipped, done } = bucketTasksForDay(tasks, TODAY);
    return {
      open: open.map((t) => t.id),
      skipped: skipped.map((t) => t.id),
      done: done.map((t) => t.id),
    };
  };
  /** A repeat already decided today, its due date rolled on. */
  const decided = (status: 'completed' | 'skipped' | 'missed'): Task => ({
    ...base,
    id: status,
    recurrence: 'daily',
    dueDate: '2026-09-03',
    completionLog: [{ date: TODAY, status, completedAt: local(TODAY, 9) }],
  });

  it('holds what is due or overdue as open, and leaves later work out', () => {
    expect(
      ids([
        { ...base, id: 'overdue', dueDate: '2026-08-30' },
        { ...base, id: 'today', dueDate: TODAY },
        { ...base, id: 'later', dueDate: '2026-09-04' },
        { ...base, id: 'undated', recurrence: 'none', dueDate: undefined },
      ]),
    ).toEqual({ open: ['overdue', 'today'], skipped: [], done: [] });
  });

  it('keeps a repeat done today on the day after its due date rolls on', () => {
    expect(ids([decided('completed')])).toEqual({ open: [], skipped: [], done: ['completed'] });
  });

  it('files a skip and a miss as set aside, not as waiting', () => {
    expect(ids([decided('skipped'), decided('missed')])).toEqual({
      open: [],
      skipped: ['skipped', 'missed'],
      done: [],
    });
  });

  it('leaves out a finished task with no day to its name', () => {
    expect(ids([{ ...base, recurrence: 'none', dueDate: TODAY, completed: true }])).toEqual({
      open: [],
      skipped: [],
      done: [],
    });
  });
});
