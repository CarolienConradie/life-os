import { cadenceLabel, timesLabel } from '@/constants/habits';
import type { Habit, HabitSkip, ISODateString } from '@/types';

import { buildHabitPeriods, habitsWithoutWholeSpan } from './analytics/habits';
import { addDays, todayISO } from './date';
import { paceLabel, spanProgress, weekProgress } from './habitDay';
import { milestoneCrossed, streakUnits } from './milestones';
import {
  currentStreak,
  isHabitDueOn,
  isPeriodComplete,
  longestStreak,
  periodCompletions,
  spanOf,
} from './streak';

/**
 * Habits with a target across a span — a month, a stretch of N days — the way
 * a weekly one has always had a target across its week.
 */

const TODAY = todayISO();
const d = (daysAgo: number): ISODateString => addDays(TODAY, -daysAgo);

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u1',
    name: 'Call Gran',
    icon: 'call-outline',
    color: '#000',
    category: 'social',
    cadence: 'perMonth',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: `${addDays(TODAY, -400)}T08:00:00.000Z`,
    updatedAt: `${TODAY}T08:00:00.000Z`,
    ...over,
  } as Habit;
}

/** The first of the month `k` months before this one. */
function monthStart(k: number): ISODateString {
  let start = `${TODAY.slice(0, 8)}01`;
  for (let i = 0; i < k; i += 1) start = `${addDays(start, -1).slice(0, 8)}01`;
  return start;
}

describe('the span a day belongs to', () => {
  it('runs a month from the 1st to its last day, a leap February included', () => {
    const h = habit();
    expect(spanOf(h, '2026-02-14')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(spanOf(h, '2028-02-29')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(spanOf(h, '2026-10-31')).toEqual({ start: '2026-10-01', end: '2026-10-31' });
  });

  it('runs stretches back to back from the anchor, and before it', () => {
    const h = habit({ cadence: 'perDays', intervalDays: 10, intervalStartDate: '2026-10-01' });
    expect(spanOf(h, '2026-10-01')).toEqual({ start: '2026-10-01', end: '2026-10-10' });
    expect(spanOf(h, '2026-10-13')).toEqual({ start: '2026-10-11', end: '2026-10-20' });
    expect(spanOf(h, '2026-09-30')).toEqual({ start: '2026-09-21', end: '2026-09-30' });
  });

  it('is none for a habit counted day by day', () => {
    expect(spanOf(habit({ cadence: 'daily' }), '2026-10-13')).toBeNull();
  });
});

describe('a span habit is due every day of its span, and done once the span is', () => {
  const h = habit({ targetPerPeriod: 2, completedDates: ['2026-10-02', '2026-10-09'] });

  it('may be done on any day of it', () => {
    expect(isHabitDueOn(h, '2026-10-20')).toBe(true);
    expect(periodCompletions(h, '2026-10-20')).toBe(2);
  });

  it('is met for the month, and starts again on the 1st', () => {
    expect(isPeriodComplete(h, '2026-10-31')).toBe(true);
    expect(isPeriodComplete(h, '2026-11-01')).toBe(false);
  });
});

describe('streaks count spans', () => {
  it('counts whole months met, with this one pending and a short one ending the run', () => {
    const twice = (k: number) => [monthStart(k), addDays(monthStart(k), 3)];
    const h = habit({
      targetPerPeriod: 2,
      // Met 1–3 months back, short 4 back, met 5–9 back.
      completedDates: [
        ...[1, 2, 3].flatMap(twice),
        monthStart(4),
        ...[5, 6, 7, 8, 9].flatMap(twice),
      ],
    });
    expect(currentStreak(h)).toBe(3);
    expect(longestStreak(h)).toBe(5);
  });

  it('passes over a stretch set aside, as a week is', () => {
    // Five-day stretches from d(49): the current one is d(4)…d(0).
    const skips: HabitSkip[] = [{ date: d(19), keepStreak: true, createdAt: d(19) }];
    const h = habit({
      cadence: 'perDays',
      intervalDays: 5,
      intervalStartDate: d(49),
      completedDates: [d(8), d(13), d(23)],
      skips,
    });
    // d(9)…d(5) and d(14)…d(10) met, d(19)…d(15) excused, d(24)…d(20) met,
    // d(29)…d(25) blank.
    expect(currentStreak(h)).toBe(3);
  });
});

describe('on pace, as arithmetic', () => {
  const h = habit({ targetPerPeriod: 3, completedDates: ['2026-10-02'] });

  it('says where the span stands and how long it has left', () => {
    expect(spanProgress(h, '2026-10-13', '2026-10-13')).toEqual({
      span: { start: '2026-10-01', end: '2026-10-31' },
      done: 1,
      target: 3,
      daysLeft: 19,
    });
    expect(paceLabel(h, '2026-10-13', '2026-10-13')).toBe('1 of 3 this month · 19 days left');
  });

  it('says "that month", and no days left, for one that is over', () => {
    expect(paceLabel(h, '2026-09-10', '2026-10-13')).toBe('0 of 3 that month');
  });

  it('says done once it is', () => {
    expect(paceLabel(habit({ completedDates: ['2026-10-02'] }), '2026-10-13', '2026-10-13')).toBe(
      'Done this month',
    );
  });

  it('names a stretch by its length', () => {
    const s = habit({
      cadence: 'perDays',
      intervalDays: 10,
      intervalStartDate: '2026-10-11',
      targetPerPeriod: 2,
    });
    expect(paceLabel(s, '2026-10-13', '2026-10-13')).toBe('0 of 2 these 10 days · 8 days left');
  });

  it('reads the span, not the calendar week, for "this week so far"', () => {
    expect(weekProgress(h, '2026-10-13')).toEqual({ done: 1, due: 3 });
  });
});

describe('Analytics counts whole spans only', () => {
  const h = habit({
    targetPerPeriod: 2,
    completedDates: ['2026-08-03', '2026-08-20', '2026-09-04'],
  });

  it('holds the whole months a window contains, and not the one still running', () => {
    const periods = buildHabitPeriods(h, 90, '2026-10-13');
    expect(periods.map((p) => [p.start, p.end, p.credited])).toEqual([
      ['2026-08-01', '2026-08-31', 2],
      ['2026-09-01', '2026-09-30', 1],
    ]);
  });

  it('has nothing to say in a window with no whole month in it', () => {
    expect(buildHabitPeriods(h, 30, '2026-10-13')).toEqual([]);
  });

  it('names a span habit the window holds no whole span of, rather than dropping it', () => {
    const daily = habit({ id: 'd', cadence: 'daily' });
    expect(habitsWithoutWholeSpan([h, daily], 28, '2026-10-13')).toEqual([h]);
    expect(habitsWithoutWholeSpan([h, daily], 91, '2026-10-13')).toEqual([]);
  });

  it('leaves a span ending today pending until it is decided', () => {
    // 30 September: the month's last day, not over yet, one of two logged.
    expect(buildHabitPeriods(h, 90, '2026-09-30').map((p) => p.start)).toEqual(['2026-08-01']);
  });
});

describe('words', () => {
  it('names the schedule with its target', () => {
    expect(cadenceLabel({ cadence: 'perMonth', targetPerPeriod: 2 })).toBe('2× a month');
    expect(cadenceLabel({ cadence: 'perMonth', targetPerPeriod: 1 })).toBe('Once a month');
    expect(cadenceLabel({ cadence: 'perDays', intervalDays: 10, targetPerPeriod: 3 })).toBe(
      '3× in every 10 days',
    );
    expect(timesLabel({ cadence: 'perDays', targetPerPeriod: 3 })).toBeNull();
  });

  it('marks a monthly run in months', () => {
    expect(milestoneCrossed({ cadence: 'perMonth' }, 2, 3)).toBe(3);
    expect(milestoneCrossed({ cadence: 'perMonth' }, 3, 4)).toBeNull();
    expect(streakUnits({ cadence: 'perDays', intervalDays: 10 })).toBe('stretches of 10 days');
  });
});
