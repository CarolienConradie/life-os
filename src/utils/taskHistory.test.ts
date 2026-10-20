import type { Task } from '@/types';

import { addDays } from './date';
import { buildLogByDate, monthCompletionStats, taskStreak } from './taskHistory';

function mk(over: Partial<Task> = {}): Task {
  return {
    id: 't',
    userId: 'u',
    title: 'T',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

/** A timestamp at local noon on the given date — round-trips to that local day
 *  regardless of timezone (avoids UTC-midnight flakiness). */
function localNoon(y: number, monthIndex: number, day: number): string {
  return new Date(y, monthIndex, day, 12, 0, 0).toISOString();
}

describe('buildLogByDate', () => {
  it('includes one-time completed tasks on their completion day', () => {
    const map = buildLogByDate([
      mk({ id: 'one', completed: true, completedAt: localNoon(2026, 2, 15) }),
    ]);
    const entries = map.get('2026-03-15');
    expect(entries).toHaveLength(1);
    expect(entries![0]!.log.status).toBe('completed');
  });

  it('includes recurring occurrence logs by their logged date', () => {
    const map = buildLogByDate([
      mk({
        id: 'rec',
        recurrence: 'daily',
        completionLog: [
          { date: '2026-03-10', status: 'skipped', completedAt: 'x' },
          { date: '2026-03-11', status: 'completed', completedAt: 'x' },
        ],
      }),
    ]);
    expect(map.get('2026-03-10')![0]!.log.status).toBe('skipped');
    expect(map.get('2026-03-11')![0]!.log.status).toBe('completed');
  });

  it('excludes incomplete one-time tasks', () => {
    expect(buildLogByDate([mk({ completed: false })]).size).toBe(0);
  });

  it('files a late completion under the day it was due, not the day it was ticked', () => {
    const map = buildLogByDate([
      mk({
        id: 'late',
        completed: true,
        dueDate: '2026-03-14',
        completedAt: localNoon(2026, 2, 15),
      }),
    ]);
    expect(map.get('2026-03-14')).toHaveLength(1);
    expect(map.get('2026-03-15')).toBeUndefined();
  });

  it('keeps the completion day when a task is finished early', () => {
    const map = buildLogByDate([
      mk({
        id: 'early',
        completed: true,
        dueDate: '2026-03-20',
        completedAt: localNoon(2026, 2, 15),
      }),
    ]);
    expect(map.get('2026-03-15')).toHaveLength(1);
    expect(map.get('2026-03-20')).toBeUndefined();
  });

  it('falls back to the completion day when a task has no due date', () => {
    const map = buildLogByDate([
      mk({ id: 'undated', completed: true, completedAt: localNoon(2026, 2, 15) }),
    ]);
    expect(map.get('2026-03-15')).toHaveLength(1);
  });
});

describe('monthCompletionStats', () => {
  it('counts by status within the given month only', () => {
    const map = buildLogByDate([
      mk({
        id: 'rec',
        recurrence: 'daily',
        completionLog: [
          { date: '2026-03-01', status: 'completed', completedAt: 'x' },
          { date: '2026-03-02', status: 'skipped', completedAt: 'x' },
          { date: '2026-03-03', status: 'missed', completedAt: 'x' },
          { date: '2026-04-01', status: 'completed', completedAt: 'x' },
        ],
      }),
    ]);
    expect(monthCompletionStats(map, 2026, 2)).toEqual({ completed: 1, skipped: 1, missed: 1 });
  });

  it('stops at `until`, so a skip decided early for next week is not counted yet', () => {
    const map = buildLogByDate([
      mk({
        id: 'rec',
        recurrence: 'weekly',
        completionLog: [
          { date: '2026-10-12', status: 'completed', completedAt: 'x' },
          { date: '2026-10-26', status: 'skipped', completedAt: 'x' },
        ],
      }),
    ]);
    expect(monthCompletionStats(map, 2026, 9, '2026-10-19')).toEqual({
      completed: 1,
      skipped: 0,
      missed: 0,
    });
  });
});

describe('taskStreak', () => {
  const TODAY = '2026-10-20';
  const ago = (n: number) => addDays(TODAY, -n);
  // A daily repeat with these days logged, and its next due date tomorrow.
  const daily = (
    log: [number, 'completed' | 'skipped' | 'missed'][],
    dueDate = addDays(TODAY, 1),
  ) =>
    mk({
      id: 'daily',
      recurrence: 'daily',
      dueDate,
      completionLog: log.map(([n, status]) => ({
        date: ago(n),
        status,
        completedAt: `${ago(n)}T12:00:00.000Z`,
      })),
    });
  const streakOf = (tasks: Task[]) => taskStreak(tasks, buildLogByDate(tasks), TODAY);

  it('counts days with something done, ending today', () => {
    expect(
      streakOf([
        daily([
          [0, 'completed'],
          [1, 'completed'],
          [2, 'completed'],
        ]),
      ]).days,
    ).toBe(3);
  });

  it('keeps the streak when today has nothing done yet', () => {
    expect(
      streakOf([
        daily(
          [
            [1, 'completed'],
            [2, 'completed'],
          ],
          TODAY,
        ),
      ]).days,
    ).toBe(2);
  });

  it('ends at a day something passed undone', () => {
    const s = streakOf([
      daily([
        [0, 'completed'],
        [1, 'completed'],
        [2, 'missed'],
        [3, 'completed'],
      ]),
    ]);
    expect(s.days).toBe(2);
  });

  it('holds through a skip and a day with nothing due', () => {
    // Yesterday skipped; the day before, nothing was due at all.
    const repeat = daily([
      [0, 'completed'],
      [1, 'skipped'],
      [3, 'completed'],
      [4, 'completed'],
    ]);
    expect(streakOf([repeat]).days).toBe(3);
  });

  it('ends at a one-off’s due day gone by with it still open', () => {
    const open = mk({ id: 'open', dueDate: ago(2) });
    const doneLate = mk({
      id: 'late',
      dueDate: ago(3),
      completed: true,
      completedAt: `${ago(1)}T12:00:00.000Z`,
    });
    // Done late files under its due day, so that day still counts.
    expect(
      streakOf([
        daily([
          [0, 'completed'],
          [1, 'completed'],
        ]),
        open,
        doneLate,
      ]).days,
    ).toBe(2);
    expect(
      streakOf([
        daily([
          [0, 'completed'],
          [1, 'completed'],
        ]),
        doneLate,
      ]).days,
    ).toBe(3);
  });

  it('ends at a repeat still owed from a day gone by', () => {
    // Owed since 2 days ago, unlogged; done on the days after it anyway.
    const owed = mk({ id: 'owed', recurrence: 'daily', dueDate: ago(2) });
    expect(
      streakOf([
        daily([
          [0, 'completed'],
          [1, 'completed'],
        ]),
        owed,
      ]).days,
    ).toBe(2);
  });

  it('says how many of the last 30 days that asked for something had something done', () => {
    const s = streakOf([
      daily([
        [0, 'completed'],
        [1, 'completed'],
        [2, 'missed'],
        [3, 'skipped'],
        [40, 'missed'],
      ]),
    ]);
    expect(s).toEqual({ days: 2, kept: 2, asked: 3 });
  });
});
