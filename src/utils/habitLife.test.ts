import type { Habit } from '@/types';

import { buildHabitPeriods } from './analytics/habits';
import { addDays } from './date';
import { challengeLabel, challengeProgress } from './habitChallenge';
import { habitsForDay, isScheduledOn } from './habitDay';
import { challengeDay, habitStart, isLiveOn } from './habitLife';
import { quitRun } from './habitQuit';
import { isHabitDueOn } from './streak';

const TODAY = '2026-10-14';
const day = (n: number) => addDays(TODAY, -n);
/** A stored instant for a local wall-clock time, so its local day is the same in every zone. */
const at = (dateTime: string) => new Date(dateTime).toISOString();

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h',
    userId: 'u',
    name: 'Cold shower',
    icon: 'water-outline',
    color: '#000',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: at(`${day(40)}T08:00:00`),
    updatedAt: `${TODAY}T08:00:00.000Z`,
    ...over,
  } as Habit;
}

describe('when a habit starts', () => {
  it('is the day it was made unless it says otherwise', () => {
    expect(habitStart(habit())).toBe(day(40));
    expect(habitStart(habit({ startDate: day(-3) }))).toBe(day(-3));
  });

  it('owes nothing before a start still ahead, and is on no day’s list', () => {
    const monday = habit({ startDate: '2026-10-19' });
    expect(isScheduledOn(monday, TODAY)).toBe(false);
    expect(habitsForDay([monday], TODAY).due).toEqual([]);
    expect(buildHabitPeriods(monday, 30, TODAY)).toEqual([]);
  });

  it('counts from a start carried over from before it was made', () => {
    const carried = habit({ startDate: day(60) });
    // Sixty days back, not forty: the days before the app knew of it count.
    expect(buildHabitPeriods(carried, 90, TODAY)[0]!.start).toBe(day(60));
  });
});

describe('a challenge', () => {
  const thirty = (over: Partial<Habit> = {}) =>
    habit({ startDate: day(11), endDate: addDays(day(11), 29), ...over });

  it('knows which day it is on', () => {
    expect(challengeDay(thirty(), TODAY)).toEqual({ day: 12, length: 30, finished: false });
    expect(challengeLabel(thirty(), TODAY)).toBe('Day 12 of 30');
    expect(challengeLabel(habit({ startDate: '2026-10-17', endDate: '2026-10-30' }), TODAY)).toBe(
      'Starts in 3 days',
    );
    expect(challengeDay(habit(), TODAY)).toBeNull();
  });

  it('counts kept days as the rates do, leaving an undecided today out', () => {
    // Done on ten of the eleven days before today.
    const done = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(day);
    const p = challengeProgress(thirty({ completedDates: done }), TODAY)!;
    expect([p.kept, p.counted]).toEqual([10, 11]);
  });

  it('stops being due after its last day, and goes to the finished pile', () => {
    const over = habit({ startDate: day(35), endDate: day(6) });
    expect(isHabitDueOn(over, day(6))).toBe(true);
    expect(isHabitDueOn(over, day(5))).toBe(false);
    expect(isLiveOn(over, TODAY)).toBe(false);
    const list = habitsForDay([over], TODAY);
    expect(list.ended).toEqual([over]);
    expect(list.due).toEqual([]);
  });

  it('is read whole once it is over', () => {
    const over = habit({
      startDate: day(35),
      endDate: day(6),
      completedDates: Array.from({ length: 27 }, (_, i) => day(6 + i)),
    });
    const p = challengeProgress(over, TODAY)!;
    expect(p.finished).toBe(true);
    expect([p.kept, p.counted]).toEqual([27, 30]);
    expect(challengeLabel(over, TODAY)).toBe('Finished · 27 of 30 kept');
  });

  it('stops a quit habit’s counter on its last day', () => {
    const dry = habit({
      kind: 'quit',
      allowance: 0,
      slipLog: [],
      startDate: day(40),
      endDate: day(10),
    });
    expect(quitRun(dry, TODAY).days).toBe(30);
    expect(challengeLabel(dry, TODAY)).toBe('Finished · 31 of 31 clear');
  });
});
