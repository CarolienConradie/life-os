import type { Task } from '@/types';
import { loadOf } from '@/utils/dayLoad';

import {
  doneThisWeek,
  overdueForReview,
  reviewDueOn,
  sweepForReview,
  weekStartOf,
} from './weeklyReview';

const TODAY = '2026-10-19'; // a Monday

const mk = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id,
    userId: 'u',
    title: id,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;

describe('the weekly review’s questions', () => {
  it('finds what’s overdue, oldest first: one-offs, and repeats still owing a day', () => {
    const rows = overdueForReview(
      [
        mk('late', { dueDate: '2026-10-15' }),
        mk('later', { dueDate: '2026-10-12' }),
        mk('today', { dueDate: TODAY }),
        mk('done', { dueDate: '2026-10-12', completed: true }),
        mk('parked', { dueDate: '2026-10-12', someday: true }),
        mk('owing', { recurrence: 'daily', dueDate: '2026-10-17' }),
        mk('settled', {
          recurrence: 'daily',
          dueDate: '2026-10-17',
          completionLog: [{ date: '2026-10-17', status: 'skipped', completedAt: 'x' }],
        }),
      ],
      TODAY,
    );
    expect(rows.map((t) => t.id)).toEqual(['later', 'late', 'owing']);
  });

  it('sweeps what’s waiting with no day — a plan gone by too — and what’s parked', () => {
    const { anytime, someday } = sweepForReview(
      [
        mk('old', { createdAt: '2026-09-01T08:00:00.000Z' }),
        mk('new', { createdAt: '2026-10-10T08:00:00.000Z' }),
        mk('dated', { dueDate: '2026-10-25' }),
        mk('planned', { plannedOn: TODAY }),
        mk('stale plan', { plannedOn: '2026-10-18', createdAt: '2026-10-05T08:00:00.000Z' }),
        mk('parked', { someday: true }),
        mk('repeat', { recurrence: 'daily' }),
      ],
      TODAY,
    );
    expect(anytime.map((t) => t.id)).toEqual(['new', 'stale plan', 'old']);
    expect(someday.map((t) => t.id)).toEqual(['parked']);
  });

  it('lists what got done in the seven days to today', () => {
    const done = doneThisWeek(
      [
        mk('report', {
          dueDate: '2026-10-16',
          completed: true,
          completedAt: '2026-10-16T12:00:00',
        }),
        mk('ages ago', { completed: true, completedAt: '2026-10-01T12:00:00' }),
        mk('walk', {
          recurrence: 'daily',
          completionLog: [
            { date: '2026-10-18', status: 'completed', completedAt: 'x' },
            { date: '2026-10-17', status: 'skipped', completedAt: 'x' },
          ],
        }),
      ],
      TODAY,
    );
    expect(done.map((d) => [d.title, d.date])).toEqual([
      ['walk', '2026-10-18'],
      ['report', '2026-10-16'],
    ]);
  });
});

describe('when Today offers it', () => {
  it('finds the start of the week, for a week starting on any day', () => {
    expect(weekStartOf('2026-10-22', 1)).toBe('2026-10-19');
    expect(weekStartOf('2026-10-22', 0)).toBe('2026-10-18');
    expect(weekStartOf('2026-10-19', 1)).toBe('2026-10-19');
  });

  it('is on the week’s first day, unless reviewed this week or put off', () => {
    expect(reviewDueOn(TODAY, 1, undefined, undefined)).toBe(true);
    expect(reviewDueOn('2026-10-20', 1, undefined, undefined)).toBe(false);
    expect(reviewDueOn(TODAY, 1, '2026-10-12', undefined)).toBe(true);
    expect(reviewDueOn(TODAY, 1, TODAY, undefined)).toBe(false);
    expect(reviewDueOn(TODAY, 1, undefined, '2026-10-25')).toBe(false);
    expect(reviewDueOn('2026-10-26', 1, undefined, '2026-10-25')).toBe(true);
  });
});

describe('a day’s load', () => {
  it('counts free time around tasks and routines — not a replaced routine — and what won’t fit', () => {
    expect(
      loadOf({
        blocks: [{ startMinutes: 9 * 60, durationMinutes: 60 }],
        bands: [
          { startMinutes: 7 * 60, durationMinutes: 30 },
          { startMinutes: 12 * 60, durationMinutes: 60, replacedBy: {} as never },
        ],
        unscheduledMinutes: [30, 45],
        windowStart: 8 * 60,
        windowEnd: 10 * 60,
      }),
    ).toEqual({ free: 60, unscheduled: 75, over: 15 });
  });
});
