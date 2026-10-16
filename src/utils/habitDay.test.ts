import type { Habit, HabitCadence, HabitSkip, ISODateString } from '@/types';

import { addDays } from './date';
import { dayCount, habitsForDay, isScheduledOn, openCount, weekProgress } from './habitDay';

/**
 * The one answer to "what is mine to do on this day". Every surface — the
 * Habits screen, the Dashboard, Up next, the day strip — reads it, so the
 * tests pin the cases where they used to disagree.
 */

const TUESDAY = '2026-10-13';
const MONDAY = '2026-10-12';
/** A stored instant for a local wall-clock time, so its local day is the same in every zone. */
const at = (dateTime: string) => new Date(dateTime).toISOString();

function habit(id: string, overrides: Partial<Habit> = {}): Habit {
  return {
    id,
    userId: 'u1',
    name: id,
    icon: 'leaf-outline',
    color: '#7E9B8A',
    category: 'wellness',
    cadence: 'daily' as HabitCadence,
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: at('2026-01-01T08:00:00'),
    updatedAt: '2026-01-01T08:00:00.000Z',
    ...overrides,
  } as Habit;
}

const skip = (date: ISODateString, keepStreak = true): HabitSkip =>
  ({ date, keepStreak, createdAt: `${date}T09:00:00.000Z` }) as HabitSkip;

describe('which habits a day holds', () => {
  it('leaves a Monday–Wednesday–Friday habit out of a Tuesday, but keeps it loggable', () => {
    const mwf = habit('mwf', { cadence: 'specificDays', scheduleDays: [1, 3, 5] });
    const daily = habit('daily');
    const day = habitsForDay([mwf, daily], TUESDAY);
    expect(day.due.map((h) => h.id)).toEqual(['daily']);
    expect(day.notDue.map((h) => h.id)).toEqual(['mwf']);
    expect(habitsForDay([mwf, daily], MONDAY).due.map((h) => h.id)).toEqual(['mwf', 'daily']);
  });

  it('answers for every cadence on a day it is due and a day it is not', () => {
    const cases: [Partial<Habit>, ISODateString, ISODateString][] = [
      [{ cadence: 'interval', intervalDays: 2, intervalStartDate: '2026-10-11' }, TUESDAY, MONDAY],
      [{ cadence: 'monthly', monthDay: 13 }, TUESDAY, MONDAY],
      // The second Tuesday of October 2026 is the 13th.
      [{ cadence: 'nthWeekday', nthWeek: 2, nthWeekday: 2 }, TUESDAY, '2026-10-06'],
    ];
    for (const [over, due, notDue] of cases) {
      const h = habit('h', over);
      expect(habitsForDay([h], due).due).toHaveLength(1);
      expect(habitsForDay([h], notDue).notDue).toHaveLength(1);
    }
  });

  it('puts a weekly habit on every day of its week', () => {
    const weekly = habit('w', { cadence: 'weekly', targetPerPeriod: 3 });
    expect(habitsForDay([weekly], TUESDAY).due).toHaveLength(1);
  });

  it('holds nothing from before a habit existed, and nothing archived', () => {
    const young = habit('young', { createdAt: at(`${TUESDAY}T08:00:00`) });
    const archived = habit('old', { archived: true });
    expect(habitsForDay([young, archived], MONDAY)).toEqual({
      due: [],
      notDue: [],
      skipped: [],
      done: [],
      open: [],
      paused: [],
      quit: [],
      ended: [],
    });
    expect(habitsForDay([young], TUESDAY).due).toHaveLength(1);
  });

  it('splits the due habits into done, skipped and open', () => {
    const done = habit('done', { completedDates: [TUESDAY] });
    const skipped = habit('skipped', { skips: [skip(TUESDAY, false)] });
    const open = habit('open');
    const partial = habit('partial', { targetPerPeriod: 3, completedDates: [TUESDAY] });
    const day = habitsForDay([done, skipped, open, partial], TUESDAY);
    expect(day.done.map((h) => h.id)).toEqual(['done']);
    expect(day.skipped.map((h) => h.id)).toEqual(['skipped']);
    expect(day.open.map((h) => h.id)).toEqual(['open', 'partial']);
  });
});

describe('the day count', () => {
  it('takes skips out of both halves and names them', () => {
    const day = habitsForDay(
      [
        habit('a', { completedDates: [TUESDAY] }),
        habit('b', { skips: [skip(TUESDAY)] }),
        habit('c'),
        habit('mwf', { cadence: 'specificDays', scheduleDays: [1, 3, 5] }),
      ],
      TUESDAY,
    );
    // The Mon–Wed–Fri habit is not in it at all; the skipped one is named.
    expect(dayCount(day)).toEqual({ done: 1, of: 2, skipped: 1 });
  });
});

describe('this week, in the habit own terms', () => {
  it('counts a Monday–Wednesday–Friday habit out of three, not seven', () => {
    const mwf = habit('mwf', {
      cadence: 'specificDays',
      scheduleDays: [1, 3, 5],
      completedDates: [MONDAY],
    });
    // The whole week's three, including the two still to come.
    expect(weekProgress(mwf, TUESDAY)).toEqual({ done: 1, due: 3 });
  });

  it('counts a daily habit out of seven and leaves skipped days out', () => {
    const daily = habit('d', { completedDates: [MONDAY], skips: [skip(TUESDAY)] });
    expect(weekProgress(daily, TUESDAY)).toEqual({ done: 1, due: 6 });
  });

  it('counts a weekly habit in sessions against its target, capped', () => {
    const weekly = habit('w', {
      cadence: 'weekly',
      targetPerPeriod: 3,
      completedDates: [MONDAY, MONDAY, TUESDAY, TUESDAY],
    });
    expect(weekProgress(weekly, TUESDAY)).toEqual({ done: 3, due: 3 });
  });

  it('counts a habit only from the day it was made', () => {
    const young = habit('y', { createdAt: at(`${TUESDAY}T08:00:00`) });
    // Tuesday to Sunday: six days, not seven.
    expect(weekProgress(young, TUESDAY).due).toBe(6);
  });

  it('agrees with isScheduledOn on every day it counts', () => {
    const interval = habit('i', {
      cadence: 'interval',
      intervalDays: 3,
      intervalStartDate: '2026-10-01',
    });
    const start = '2026-10-12';
    const scheduled = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) =>
      isScheduledOn(interval, d),
    );
    expect(weekProgress(interval, TUESDAY).due).toBe(scheduled.length);
  });
});

describe('the count on the app icon', () => {
  it('is what is still to do: due, not done, not set aside — and nothing owed by the rest', () => {
    const open = habit('open');
    const done = habit('done', { completedDates: [TUESDAY] });
    const skipped = habit('skipped', { skips: [skip(TUESDAY, true)] });
    const quit = habit('quit', { kind: 'quit' });
    const paused = habit('paused', {
      pauses: [{ from: TUESDAY, until: null, createdAt: `${TUESDAY}T08:00:00.000Z` }],
    });
    expect(openCount([open, done, skipped, quit, paused], TUESDAY)).toBe(1);
    expect(openCount([done], TUESDAY)).toBe(0);
  });
});
