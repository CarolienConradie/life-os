import type { Habit, HabitCadence, HabitSkip, ISODateString } from '@/types';

import { addDays, todayISO } from './date';
import { currentStreak, isHabitDueOn, longestStreak, weekStartISO } from './streak';

/**
 * Streak semantics: a day stays in the run only if the user said something about
 * it — logged it, or deliberately skipped it. A scheduled day left blank ends
 * the run. Today is always pending.
 */

const TODAY = todayISO();
/** `d(0)` is today, `d(1)` yesterday, and so on — how the streak walk reads. */
const d = (daysAgo: number): ISODateString => addDays(TODAY, -daysAgo);

function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u1',
    name: 'Meditate',
    icon: 'leaf-outline',
    color: '#7E9B8A',
    category: 'wellness',
    cadence: 'daily' as HabitCadence,
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: addDays(TODAY, -365),
    updatedAt: TODAY,
    ...overrides,
  } as Habit;
}

const skip = (date: ISODateString, keepStreak: boolean): HabitSkip =>
  ({ date, keepStreak }) as HabitSkip;

describe('currentStreak: a blank day ends the run', () => {
  it('counts an unbroken run of logged days', () => {
    expect(currentStreak(habit({ completedDates: [d(0), d(1), d(2), d(3)] }))).toBe(4);
  });

  it('stops at the first blank day instead of forgiving it', () => {
    // d(2) was left blank. Under the old rule this returned 3 (one miss forgiven).
    expect(currentStreak(habit({ completedDates: [d(0), d(1), d(3), d(4)] }))).toBe(2);
  });

  it('is zero when yesterday was left blank and today is not logged', () => {
    expect(currentStreak(habit({ completedDates: [d(2), d(3)] }))).toBe(0);
  });

  it('treats today as pending, so a run stays alive before you log it', () => {
    expect(currentStreak(habit({ completedDates: [d(1), d(2), d(3)] }))).toBe(3);
  });

  it('returns 0 for a habit that has never been logged', () => {
    expect(currentStreak(habit())).toBe(0);
  });
});

describe('currentStreak: deliberate skips', () => {
  it('an excused skip bridges the run without counting', () => {
    const h = habit({ completedDates: [d(0), d(1), d(3), d(4)], skips: [skip(d(2), true)] });
    expect(currentStreak(h)).toBe(4);
  });

  it('an owned miss ends the run', () => {
    const h = habit({ completedDates: [d(0), d(1), d(3), d(4)], skips: [skip(d(2), false)] });
    expect(currentStreak(h)).toBe(2);
  });

  it('an owned miss today ends it immediately', () => {
    const h = habit({ completedDates: [d(1), d(2)], skips: [skip(TODAY, false)] });
    expect(currentStreak(h)).toBe(0);
  });

  it('bridges several consecutive excused skips', () => {
    const h = habit({
      completedDates: [d(0), d(4)],
      skips: [skip(d(1), true), skip(d(2), true), skip(d(3), true)],
    });
    expect(currentStreak(h)).toBe(2);
  });
});

describe('currentStreak: only scheduled days can break it', () => {
  it('a specificDays habit is not broken by the days it is not due', () => {
    // Due Mondays only. Log the last three Mondays; every other day is blank.
    const mondays: ISODateString[] = [];
    for (let i = 0; i < 28; i += 1) {
      if (new Date(`${d(i)}T00:00:00`).getDay() === 1) mondays.push(d(i));
    }
    const h = habit({
      cadence: 'specificDays',
      scheduleDays: [1],
      completedDates: mondays.slice(0, 3),
    });
    expect(currentStreak(h)).toBe(3);
  });

  it('a specificDays habit still breaks on a due day left blank', () => {
    const dueDays: ISODateString[] = [];
    for (let i = 0; i < 28; i += 1) {
      if (new Date(`${d(i)}T00:00:00`).getDay() === 1) dueDays.push(d(i));
    }
    // Skip the *second* most recent Monday — a genuine miss on a scheduled day.
    const h = habit({
      cadence: 'specificDays',
      scheduleDays: [1],
      completedDates: [dueDays[0]!, dueDays[2]!],
    });
    expect(currentStreak(h)).toBe(1);
  });

  it('an interval habit is not broken by its off days', () => {
    const h = habit({
      cadence: 'interval',
      intervalDays: 3,
      intervalStartDate: d(9),
      completedDates: [d(0), d(3), d(6), d(9)],
    });
    expect(currentStreak(h)).toBe(4);
  });
});

describe('currentStreak: multi-count and grace days', () => {
  it('a day short of its target does not count and ends the run', () => {
    const h = habit({ targetPerPeriod: 3, completedDates: [d(0), d(0), d(0), d(1), d(1)] });
    expect(currentStreak(h)).toBe(1);
  });

  it('a grace day bridges the run', () => {
    const h = habit({ completedDates: [d(0), d(1), d(3)] });
    expect(currentStreak(h, { isGraceDay: (date) => date === d(2) })).toBe(3);
  });

  it('without the grace predicate the same gap breaks it', () => {
    expect(currentStreak(habit({ completedDates: [d(0), d(1), d(3)] }))).toBe(2);
  });
});

describe('weekly streaks set aside a week the way daily ones set aside a day', () => {
  const week = (n: number) => addDays(weekStartISO(TODAY), -7 * n);
  const weekly = (over: Partial<Habit> = {}) =>
    habit({ cadence: 'weekly', completedDates: [week(1), week(3)], ...over });

  it('bridges a week with an excused skip in it', () => {
    const h = weekly({ skips: [skip(addDays(week(2), 2), true)] });
    expect(currentStreak(h)).toBe(2);
    expect(longestStreak(h)).toBe(2);
  });

  it('still breaks on a week with an owned miss', () => {
    const h = weekly({ skips: [skip(addDays(week(2), 2), false)] });
    expect(currentStreak(h)).toBe(1);
    expect(longestStreak(h)).toBe(1);
  });

  it('breaks on a week with nothing said about it', () => {
    expect(currentStreak(weekly())).toBe(1);
  });

  it('bridges a week inside a grace window', () => {
    const graceDay = addDays(week(2), 3);
    expect(currentStreak(weekly(), { isGraceDay: (d) => d === graceDay })).toBe(2);
  });

  it('keeps this week pending rather than a miss', () => {
    expect(currentStreak(habit({ cadence: 'weekly', completedDates: [week(1)] }))).toBe(1);
  });
});

describe('a monthly habit on a day some months do not have', () => {
  const on31st = habit({ cadence: 'monthly', monthDay: 31 });
  it('is due on the last day of a shorter month', () => {
    expect(isHabitDueOn(on31st, '2026-02-28')).toBe(true);
    expect(isHabitDueOn(on31st, '2026-04-30')).toBe(true);
    expect(isHabitDueOn(on31st, '2026-04-29')).toBe(false);
    expect(isHabitDueOn(on31st, '2026-03-31')).toBe(true);
    expect(isHabitDueOn(on31st, '2026-03-30')).toBe(false);
  });
});

describe('currentStreak: weekly cadence', () => {
  it('counts consecutive complete weeks', () => {
    const h = habit({ cadence: 'weekly', completedDates: [TODAY, addDays(TODAY, -7)] });
    expect(currentStreak(h)).toBeGreaterThanOrEqual(1);
  });

  it('is zero when neither this week nor last week met the target', () => {
    const h = habit({ cadence: 'weekly', completedDates: [addDays(TODAY, -30)] });
    expect(currentStreak(h)).toBe(0);
  });
});

describe('longestStreak agrees with currentStreak', () => {
  it('does not forgive a blank day either', () => {
    // Two runs of 2, separated by a blank day — not one run of 5.
    expect(longestStreak(habit({ completedDates: [d(0), d(1), d(3), d(4)] }))).toBe(2);
  });

  it('bridges an excused skip', () => {
    const h = habit({ completedDates: [d(0), d(1), d(3), d(4)], skips: [skip(d(2), true)] });
    expect(longestStreak(h)).toBe(4);
  });

  it('reports the best historical run, not the current one', () => {
    const h = habit({ completedDates: [d(0), d(5), d(6), d(7), d(8)] });
    expect(longestStreak(h)).toBe(4);
    expect(currentStreak(h)).toBe(1);
  });

  it('is zero with no completions', () => {
    expect(longestStreak(habit())).toBe(0);
  });
});
