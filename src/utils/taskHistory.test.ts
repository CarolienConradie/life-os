import type { Task } from '@/types';

import { addDays, todayISO } from './date';
import {
  buildLogByDate,
  completionStreak,
  type HistoryEntry,
  monthCompletionStats,
} from './taskHistory';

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

describe('completionStreak', () => {
  function mapFrom(dates: string[]): Map<string, HistoryEntry[]> {
    const m = new Map<string, HistoryEntry[]>();
    for (const d of dates) {
      m.set(d, [{ task: mk(), log: { date: d, status: 'completed', completedAt: 'x' } }]);
    }
    return m;
  }

  it('counts consecutive days ending today', () => {
    const today = todayISO();
    const m = mapFrom([today, addDays(today, -1), addDays(today, -2)]);
    expect(completionStreak(m, today)).toBe(3);
  });

  it('keeps the streak when today has no completion yet (grace)', () => {
    const today = todayISO();
    const m = mapFrom([addDays(today, -1), addDays(today, -2)]);
    expect(completionStreak(m, today)).toBe(2);
  });

  it('is zero when neither today nor yesterday has a completion', () => {
    const today = todayISO();
    expect(completionStreak(mapFrom([addDays(today, -3)]), today)).toBe(0);
  });

  it('stops at the first gap', () => {
    const today = todayISO();
    const m = mapFrom([today, addDays(today, -1), addDays(today, -3)]);
    expect(completionStreak(m, today)).toBe(2);
  });
});
