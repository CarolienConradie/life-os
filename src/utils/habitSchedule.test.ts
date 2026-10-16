import type { Habit } from '@/types';

import { buildHabitFindings } from './analytics/habits';
import { addDays } from './date';
import { habitAsOf, scheduleChangesWithin, withScheduleChange } from './habitSchedule';
import { currentStreak, isHabitDueOn, isPeriodComplete } from './streak';

/**
 * An edit to a habit's schedule changes the days from the edit on, never the
 * days before it.
 */

const TODAY = '2026-10-13'; // a Tuesday

// The streak reads the real clock; these cases are written for TODAY. Without
// this they passed on the 13th and 14th and broke every push from the 15th.
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T12:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});
const day = (n: number) => addDays(TODAY, -n);
const LAST_TUESDAY = day(7);
/** A stored instant for a local wall-clock time, so its local day is the same in every zone. */
const at = (dateTime: string) => new Date(dateTime).toISOString();

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u',
    name: 'Gym',
    icon: 'barbell-outline',
    color: '#B5763F',
    category: 'movement',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: at(`${day(60)}T08:00:00`),
    updatedAt: `${day(60)}T08:00:00.000Z`,
    ...over,
  } as Habit;
}

/** The habit after the store applies `patch` today. */
function edited(h: Habit, patch: Partial<Habit>, on = TODAY): Habit {
  return { ...h, ...patch, ...withScheduleChange(h, patch, on) };
}

const toMWF: Partial<Habit> = { cadence: 'specificDays', scheduleDays: [1, 3, 5] };

describe('the schedule log an edit writes', () => {
  it('writes nothing for an edit that leaves the schedule alone', () => {
    expect(withScheduleChange(habit(), { name: 'Lift' }, TODAY)).toEqual({});
    expect(withScheduleChange(habit(), { cadence: 'daily', targetPerPeriod: 1 }, TODAY)).toEqual(
      {},
    );
  });

  it('writes the old schedule from the first day and the new one from today, the first time', () => {
    expect(edited(habit(), toMWF).scheduleLog).toEqual([
      { from: day(60), cadence: 'daily', targetPerPeriod: 1 },
      { from: TODAY, cadence: 'specificDays', targetPerPeriod: 1, scheduleDays: [1, 3, 5] },
    ]);
  });

  it('replaces a same-day change rather than stacking a second', () => {
    const once = edited(habit(), toMWF);
    const twice = edited(once, { scheduleDays: [1, 3] });
    expect(twice.scheduleLog!.map((e) => e.from)).toEqual([day(60), TODAY]);
    expect(twice.scheduleLog![1]!.scheduleDays).toEqual([1, 3]);
  });

  it('adds a later change after the earlier ones', () => {
    const once = edited(habit(), toMWF, day(10));
    const later = edited(once, { cadence: 'daily', scheduleDays: undefined });
    expect(later.scheduleLog!.map((e) => [e.from, e.cadence])).toEqual([
      [day(60), 'daily'],
      [day(10), 'specificDays'],
      [TODAY, 'daily'],
    ]);
    expect(scheduleChangesWithin(later, day(30), TODAY)).toEqual([day(10), TODAY]);
  });
});

describe('the past keeps its schedule', () => {
  const gym = edited(habit(), toMWF);

  it('still owes last Tuesday, and not next Tuesday', () => {
    expect(isHabitDueOn(gym, LAST_TUESDAY)).toBe(true);
    expect(isHabitDueOn(gym, addDays(TODAY, 7))).toBe(false);
    expect(habitAsOf(gym, LAST_TUESDAY).cadence).toBe('daily');
    expect(habitAsOf(gym, TODAY).cadence).toBe('specificDays');
  });

  it('keeps a missed day missed: the streak is what it was', () => {
    // Done Monday and the Saturday before, Sunday left blank — under the old
    // daily schedule, so the run is Monday alone. Read by the new
    // Mon/Wed/Fri schedule, Sunday would be a day it was never due and the
    // run would stretch back over it to Saturday.
    const h = edited(habit({ completedDates: [day(1), day(3)] }), toMWF);
    expect(currentStreak(h)).toBe(1);
    expect(currentStreak({ ...h, scheduleLog: undefined })).toBe(2);
  });

  it('counts the old days in the rate by the schedule they had, and says it changed', () => {
    const [f] = buildHabitFindings([gym], 30, TODAY);
    // Thirty days back from yesterday, all daily: thirty days, not the dozen
    // Mondays, Wednesdays and Fridays they would be rewritten as.
    expect(f!.n).toBe(29);
    expect(f!.detail).toContain('The schedule changed on');
  });

  it('keeps an old target for the days it applied to', () => {
    const water = habit({
      targetPerPeriod: 8,
      completedDates: Array<string>(6).fill(LAST_TUESDAY),
    });
    const lowered = edited(water, { targetPerPeriod: 6 });
    // Six glasses was short of eight last week, and still is.
    expect(isPeriodComplete(lowered, LAST_TUESDAY)).toBe(false);
    expect(
      isPeriodComplete({ ...lowered, completedDates: Array<string>(6).fill(TODAY) }, TODAY),
    ).toBe(true);
  });
});
