import type { Habit, HabitPause } from '@/types';

import { buildHabitFindings } from './analytics/habits';
import { addDays } from './date';
import { habitsForDay } from './habitDay';
import { addPause, isPausedOn, pauseAround, pausedDaysBetween, resumeToday } from './habitPause';
import { currentStreak, isHabitDueOn } from './streak';

/**
 * A pause takes a habit off its schedule: one check (`isHabitDueOn`) and every
 * surface follows. These pin the pause itself and the places it must reach.
 */

const TODAY = '2026-10-13';
const day = (n: number) => addDays(TODAY, -n);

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
const pause = (from: string, until: string | null, over: Partial<HabitPause> = {}): HabitPause => ({
  from,
  until,
  createdAt: `${from}T08:00:00.000Z`,
  ...over,
});

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u',
    name: 'Walk',
    icon: 'walk-outline',
    color: '#6E8B6E',
    category: 'movement',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: `${day(120)}T08:00:00.000Z`,
    updatedAt: `${TODAY}T08:00:00.000Z`,
    ...over,
  } as Habit;
}

describe('a pause', () => {
  it('covers its days inclusively, and runs on while it has no end', () => {
    const h = habit({ pauses: [pause(day(5), day(3)), pause(day(1), null)] });
    expect(isPausedOn(h, day(6))).toBe(false);
    expect(isPausedOn(h, day(5))).toBe(true);
    expect(isPausedOn(h, day(3))).toBe(true);
    expect(isPausedOn(h, day(2))).toBe(false);
    expect(isPausedOn(h, TODAY)).toBe(true);
    expect(isPausedOn(h, addDays(TODAY, 30))).toBe(true);
  });

  it('replaces a pause it overlaps rather than stacking on it', () => {
    const h = habit({ pauses: [pause(day(3), day(1)), pause(day(30), day(25))] });
    const next = addPause(h, day(2), addDays(TODAY, 5), 'holiday', new Date(`${TODAY}T09:00:00Z`));
    expect(next.pauses!.map((p) => [p.from, p.until])).toEqual([
      [day(30), day(25)],
      [day(2), addDays(TODAY, 5)],
    ]);
    expect(next.pauses![1]!.reason).toBe('holiday');
  });

  it('resumes today: an under-way pause ends yesterday, a future one goes, history stays', () => {
    const h = habit({
      pauses: [pause(day(30), day(25)), pause(day(4), null), pause(addDays(TODAY, 10), null)],
    });
    expect(resumeToday(h, TODAY).pauses!.map((p) => [p.from, p.until])).toEqual([
      [day(30), day(25)],
      [day(4), day(1)],
    ]);
  });

  it('finds the pause around a day, or the next one coming', () => {
    const h = habit({ pauses: [pause(addDays(TODAY, 3), addDays(TODAY, 9))] });
    expect(pauseAround(h, TODAY)?.from).toBe(addDays(TODAY, 3));
    expect(pauseAround(habit(), TODAY)).toBeNull();
  });
});

describe('where a pause reaches', () => {
  const paused = habit({ pauses: [pause(day(7), day(3))] });

  it('takes the habit off its schedule, into its own group for the day', () => {
    expect(isHabitDueOn(paused, day(5))).toBe(false);
    const d = habitsForDay([paused], day(5));
    expect(d.paused).toHaveLength(1);
    expect(d.due).toHaveLength(0);
    expect(d.notDue).toHaveLength(0);
  });

  it('bridges the streak across it, as it does a day not scheduled', () => {
    const kept = Array.from({ length: 12 }, (_, i) => day(i)).filter((d) => !isPausedOn(paused, d));
    expect(currentStreak({ ...paused, completedDates: kept })).toBe(kept.length);
  });

  it('leaves paused days out of the rate, and says how many', () => {
    const kept = Array.from({ length: 30 }, (_, i) => day(i + 1)).filter(
      (d) => !isPausedOn(paused, d),
    );
    const [f] = buildHabitFindings([{ ...paused, completedDates: kept }], 30, TODAY);
    // Thirty days back from yesterday, five of them paused.
    expect(f!.n).toBe(29 - 5);
    expect(f!.detail).toContain('Paused for 5 days in this window; those days are left out.');
  });

  it('leaves a weekly habit week out when a pause falls inside it', () => {
    const weekly = habit({
      cadence: 'weekly',
      completedDates: Array.from({ length: 12 }, (_, i) => day((i + 1) * 7)),
      // Monday 28 and Tuesday 29 September: one week. A pause straddling a
      // Sunday touches two weeks, and both are left out.
      pauses: [pause(day(15), day(14))],
    });
    expect(buildHabitFindings([weekly], 91, TODAY)[0]!.n).toBe(11);
  });

  it('counts paused days within a span', () => {
    expect(pausedDaysBetween(paused, day(10), TODAY)).toBe(5);
  });
});
