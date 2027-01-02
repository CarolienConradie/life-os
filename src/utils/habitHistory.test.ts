import type { Habit } from '@/types';

import { addDays } from './date';
import { buildHabitHistory, type HabitDayStatus } from './habitHistory';

const TODAY = '2026-08-27'; // a Thursday
const d = (n: number) => addDays(TODAY, -n);

function mk(patch: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u',
    name: 'Read',
    icon: 'book-outline',
    color: '#7A8B6F',
    category: 'growth',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  } as Habit;
}

/** Statuses for the last `days` days, oldest first. */
function statuses(habit: Habit, days = 5): HabitDayStatus[] {
  return buildHabitHistory([habit], days, TODAY).rows[0]!.cells.map((c) => c.status);
}

const row = (habit: Habit, days = 5) => buildHabitHistory([habit], days, TODAY).rows[0]!;

describe('the grid tells apart the four ways a day can be blank', () => {
  it('marks a logged day done and a silent scheduled day missed', () => {
    const habit = mk({ completedDates: [d(1)] });
    expect(statuses(habit, 3)).toEqual(['missed', 'done', 'open']);
  });

  it('never calls today missed — the day is not over', () => {
    expect(statuses(mk(), 1)).toEqual(['open']);
  });

  it('calls no day before the habit started missed', () => {
    const habit = mk({ startDate: d(1), completedDates: [d(1)] });
    expect(statuses(habit, 4)).toEqual(['unscheduled', 'unscheduled', 'done', 'open']);
    expect(row(habit, 4)).toMatchObject({ scheduled: 1, adherence: 1 });
  });

  it('keeps an excused skip distinct from a silent blank', () => {
    const habit = mk({
      skips: [{ date: d(1), keepStreak: true, createdAt: '2026-08-26T10:00:00.000Z' }],
    });
    expect(statuses(habit, 3)).toEqual(['missed', 'excused', 'open']);
  });

  it('keeps an owned miss distinct from an excused one', () => {
    const habit = mk({
      skips: [{ date: d(1), keepStreak: false, createdAt: '2026-08-26T10:00:00.000Z' }],
    });
    expect(statuses(habit, 2)).toEqual(['missed-owned', 'open']);
  });
});

describe('an unscheduled day is not a missed day', () => {
  it('leaves days off a Mon/Wed/Fri schedule unscheduled', () => {
    // 2026-08-27 is a Thursday: Thu, Wed, Tue, Mon, Sun going back.
    const habit = mk({ cadence: 'specificDays', scheduleDays: [1, 3, 5] });
    expect(statuses(habit, 5)).toEqual([
      'unscheduled', // Sun
      'missed', // Mon
      'unscheduled', // Tue
      'missed', // Wed
      'unscheduled', // Thu — today, but not scheduled
    ]);
  });

  it('excludes unscheduled days from the adherence denominator', () => {
    // Two scheduled days settled in the window (Mon, Wed), one completed.
    const habit = mk({
      cadence: 'specificDays',
      scheduleDays: [1, 3, 5],
      completedDates: [d(1)], // the Wednesday
    });
    const r = row(habit, 5);

    expect(r.scheduled).toBe(2);
    expect(r.completed).toBe(1);
    expect(r.adherence).toBe(0.5);
  });

  it('withholds adherence when nothing was scheduled, rather than reporting 0%', () => {
    // No opportunity to lapse is not a lapse. A null ratio is not a zero one.
    const habit = mk({ cadence: 'specificDays', scheduleDays: [0] }); // Sundays
    expect(row(habit, 3).adherence).toBeNull();
  });
});

describe('a weekly habit makes no claim about any single day', () => {
  const weekly = (patch: Partial<Habit> = {}) =>
    mk({ cadence: 'weekly', targetPerPeriod: 3, ...patch });

  it('never marks a blank day missed', () => {
    // The target is "3 times this week". No individual day was owed.
    expect(statuses(weekly(), 3)).toEqual(['unscheduled', 'unscheduled', 'unscheduled']);
  });

  it('counts any completion as a whole day, never a partial one', () => {
    // 1 of a weekly target of 3 is not "a third of Tuesday".
    expect(statuses(weekly({ completedDates: [d(1)] }), 2)).toEqual(['done', 'unscheduled']);
  });

  it('withholds the ratio entirely and reports days completed instead', () => {
    // Any per-day denominator here would read as 100% every time.
    const r = row(weekly({ completedDates: [d(1), d(2)] }), 5);

    expect(r.adherence).toBeNull();
    expect(r.scheduled).toBe(0);
    expect(r.completed).toBe(2);
  });

  it('still shows an explicit skip', () => {
    const habit = weekly({
      skips: [{ date: d(1), keepStreak: true, createdAt: '2026-08-26T10:00:00.000Z' }],
    });
    expect(statuses(habit, 2)).toEqual(['excused', 'unscheduled']);
  });
});

describe('multi-count days', () => {
  it('marks a day short of its target partial, not done and not missed', () => {
    const habit = mk({ targetPerPeriod: 3, completedDates: [d(1), d(1)] });
    const r = row(habit, 2);

    expect(r.cells[0]!.status).toBe('partial');
    expect(r.cells[0]!.count).toBe(2);
    expect(r.cells[0]!.target).toBe(3);
  });

  it('marks a day that reached its target done', () => {
    const habit = mk({ targetPerPeriod: 2, completedDates: [d(1), d(1)] });
    expect(row(habit, 2).cells[0]!.status).toBe('done');
  });

  it('counts a partial day toward adherence — something was done', () => {
    const habit = mk({ targetPerPeriod: 3, completedDates: [d(1)] });
    expect(row(habit, 2).adherence).toBe(1);
  });
});

describe('the grid as a whole', () => {
  it('runs oldest to newest, ending on today', () => {
    const { dates } = buildHabitHistory([mk()], 3, TODAY);
    expect(dates).toEqual([d(2), d(1), TODAY]);
  });

  it('keeps one row per habit, in the order given', () => {
    const { rows } = buildHabitHistory([mk({ id: 'a' }), mk({ id: 'b' })], 3, TODAY);
    expect(rows.map((r) => r.habit.id)).toEqual(['a', 'b']);
  });
});
