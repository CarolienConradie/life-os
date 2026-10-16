import type { Habit, HabitSlip } from '@/types';

import { habitsForDay } from './habitDay';
import { isOverOn, logSlip, quitRun, removeLastSlip, slipsOn, slipsWithin } from './habitQuit';
import { isHabitDueOn } from './streak';

/** A stored instant for a local wall-clock time, so its local day is the same in every zone. */
const at = (dateTime: string) => new Date(dateTime).toISOString();

const habit = (over: Partial<Habit> = {}): Habit =>
  ({
    id: 'q',
    userId: 'u',
    name: 'No phone in bed',
    icon: 'phone-portrait-outline',
    color: '#000',
    category: 'mind',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    kind: 'quit',
    allowance: 0,
    slipLog: [],
    createdAt: at('2026-10-01T08:00:00'),
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Habit;

const slip = (date: string): HabitSlip => ({ date, at: null });
const TODAY = '2026-10-13';

describe('quit habits', () => {
  it('are never due, so nothing counts them as owed', () => {
    const q = habit();
    expect(isHabitDueOn(q, TODAY)).toBe(false);
    const day = habitsForDay([q], TODAY);
    expect(day.quit).toEqual([q]);
    expect(day.due).toEqual([]);
    expect(day.notDue).toEqual([]);
  });

  it('count a day as over only past the allowance', () => {
    const q = habit({
      allowance: 1,
      slipLog: [slip('2026-10-05'), slip('2026-10-06'), slip('2026-10-06')],
    });
    expect(slipsOn(q, '2026-10-06')).toBe(2);
    expect(isOverOn(q, '2026-10-05')).toBe(false);
    expect(isOverOn(q, '2026-10-06')).toBe(true);
    expect(isOverOn(habit({ slipLog: [slip('2026-10-05')] }), '2026-10-05')).toBe(true);
  });
});

describe('the counter', () => {
  it('counts from the start when nothing has been recorded', () => {
    expect(quitRun(habit(), TODAY)).toEqual({ days: 12, since: null, best: 12 });
  });

  it('counts calendar days from the last day over, and keeps the best', () => {
    // Started 1 Oct; slips on the 9th and the 11th. The counter read 8 on the
    // morning of the 9th, 2 on the 11th, and 2 again today.
    const q = habit({ slipLog: [slip('2026-10-09'), slip('2026-10-11')] });
    expect(quitRun(q, TODAY)).toEqual({ days: 2, since: '2026-10-11', best: 8 });
  });

  it('reads 0 on a day with a slip', () => {
    expect(quitRun(habit({ slipLog: [slip(TODAY)] }), TODAY).days).toBe(0);
  });

  it('is not reset by a slip within the allowance', () => {
    const q = habit({ allowance: 2, slipLog: [slip('2026-10-10'), slip('2026-10-10')] });
    expect(quitRun(q, TODAY).since).toBeNull();
  });

  it('ignores a slip dated after the day it reads', () => {
    expect(quitRun(habit({ slipLog: [slip('2026-10-20')] }), TODAY).days).toBe(12);
  });
});

describe('slips within a window', () => {
  it('counts slips and days over, from the start when it is younger', () => {
    const q = habit({
      allowance: 1,
      slipLog: [slip('2026-09-20'), slip('2026-10-05'), slip('2026-10-06'), slip('2026-10-06')],
    });
    // The 30-day window reaches back before 1 Oct; it starts on the 1st.
    expect(slipsWithin(q, 30, TODAY)).toEqual({ slips: 3, overDays: 1, days: 13 });
  });
});

describe('logging', () => {
  const now = new Date(2026, 9, 13, 22, 15);

  it('keeps the moment for today and none for an earlier day', () => {
    expect(logSlip(habit(), '2026-10-13', now).slipLog).toEqual([
      { date: '2026-10-13', at: now.toISOString() },
    ]);
    expect(logSlip(habit(), '2026-10-12', now).slipLog).toEqual([{ date: '2026-10-12', at: null }]);
  });

  it('takes the last slip off a day and leaves the others', () => {
    const q = habit({ slipLog: [slip('2026-10-12'), slip('2026-10-13'), slip('2026-10-12')] });
    expect(removeLastSlip(q, '2026-10-12')!.slipLog).toEqual([
      slip('2026-10-12'),
      slip('2026-10-13'),
    ]);
    expect(removeLastSlip(q, '2026-10-01')).toBeNull();
  });
});
