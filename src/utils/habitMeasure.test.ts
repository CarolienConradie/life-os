import type { Habit, HabitMeasure } from '@/types';

import {
  dayAmount,
  formatAmount,
  logAmount,
  progressLabel,
  quickAmounts,
  removeLastAmount,
} from './habitMeasure';
import { currentStreak, isPeriodComplete, periodCompletions } from './streak';

/**
 * A measured habit's amounts and its completed days must never disagree: the
 * streak, the rates and Analytics read only the days.
 */

const TODAY = '2026-10-13';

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
const YESTERDAY = '2026-10-12';
const NOW = new Date('2026-10-13T07:30:00.000Z');
const water: HabitMeasure = { kind: 'amount', target: 2000, unit: 'ml' };

function habit(over: Partial<Habit> = {}): Habit & { measure: HabitMeasure } {
  return {
    id: 'h1',
    userId: 'u',
    name: 'Water',
    icon: 'water-outline',
    color: '#5E7A6A',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: '2026-01-01T08:00:00.000Z',
    updatedAt: '2026-01-01T08:00:00.000Z',
    measure: water,
    ...over,
  } as Habit & { measure: HabitMeasure };
}

const apply = (h: Habit & { measure: HabitMeasure }, patch: Partial<Habit>) => ({
  ...h,
  ...patch,
});

describe('logging an amount', () => {
  it('adds up the day, and completes it only once the target is reached', () => {
    let h = habit();
    h = apply(h, logAmount(h, TODAY, 500, NOW, TODAY));
    expect(dayAmount(h, TODAY)).toBe(500);
    expect(isPeriodComplete(h, TODAY)).toBe(false);
    h = apply(h, logAmount(h, TODAY, 1500, NOW, TODAY));
    expect(dayAmount(h, TODAY)).toBe(2000);
    expect(isPeriodComplete(h, TODAY)).toBe(true);
    // One completion for the day, however many amounts made it.
    h = apply(h, logAmount(h, TODAY, 250, NOW, TODAY));
    expect(periodCompletions(h, TODAY)).toBe(1);
  });

  it('records when the day was met, on the day, and nothing when back-dated', () => {
    let h = habit();
    h = apply(h, logAmount(h, TODAY, 2000, NOW, TODAY));
    expect(h.completionLog).toEqual([{ date: TODAY, at: NOW.toISOString() }]);
    expect(h.amountLog![0]!.at).toBe(NOW.toISOString());

    let past = habit();
    past = apply(past, logAmount(past, YESTERDAY, 2000, NOW, TODAY));
    expect(past.completedDates).toEqual([YESTERDAY]);
    expect(past.completionLog ?? []).toEqual([]);
    expect(past.amountLog![0]!.at).toBeNull();
  });

  it('keeps the streak counting days met', () => {
    let h = habit();
    h = apply(h, logAmount(h, YESTERDAY, 2000, NOW, TODAY));
    h = apply(h, logAmount(h, TODAY, 2500, NOW, TODAY));
    expect(currentStreak(h)).toBeGreaterThanOrEqual(1);
    expect(h.completedDates.sort()).toEqual([YESTERDAY, TODAY]);
  });

  it('leaves every other day as it was', () => {
    let h = habit({
      completedDates: [YESTERDAY],
      amountLog: [{ date: YESTERDAY, value: 2000, at: null }],
    });
    h = apply(h, logAmount(h, TODAY, 100, NOW, TODAY));
    expect(h.completedDates).toEqual([YESTERDAY]);
  });
});

describe('days done before the habit was measured', () => {
  it('stay done when an amount is logged on another day', () => {
    let h = habit({ completedDates: ['2026-10-01', '2026-10-02'] });
    h = apply(h, logAmount(h, TODAY, 100, NOW, TODAY));
    expect(h.completedDates).toEqual(['2026-10-01', '2026-10-02']);
  });
});

describe('taking one off', () => {
  it('removes the last amount logged that day, and un-completes a day that drops short', () => {
    let h = habit();
    h = apply(h, logAmount(h, TODAY, 1500, NOW, TODAY));
    h = apply(h, logAmount(h, TODAY, 500, NOW, TODAY));
    expect(isPeriodComplete(h, TODAY)).toBe(true);
    h = apply(h, removeLastAmount(h, TODAY, NOW, TODAY));
    expect(dayAmount(h, TODAY)).toBe(1500);
    expect(isPeriodComplete(h, TODAY)).toBe(false);
    expect(h.completionLog ?? []).toEqual([]);
  });

  it('does nothing to a day with nothing logged', () => {
    const h = habit();
    expect(apply(h, removeLastAmount(h, TODAY, NOW, TODAY)).amountLog ?? []).toEqual([]);
  });
});

describe('words and chips', () => {
  it('says amounts in the habit unit, and minutes as hours past sixty', () => {
    expect(formatAmount(1250, water)).toBe(`${(1250).toLocaleString()} ml`);
    const reading: HabitMeasure = { kind: 'minutes', target: 75, unit: 'min' };
    expect(formatAmount(40, reading)).toBe('40 min');
    expect(formatAmount(75, reading)).toBe('1 h 15 min');
    expect(progressLabel(40, reading)).toBe('40 min of 1 h 15 min');
    expect(progressLabel(12, { kind: 'amount', target: 20, unit: 'pages' })).toBe('12 of 20 pages');
  });

  it('offers a quarter, a half and the whole target, rounded, and what is left once started', () => {
    expect(quickAmounts(water, 0)).toEqual([500, 1000, 2000]);
    expect(quickAmounts(water, 1250)).toEqual([500, 750, 1000, 2000]);
    expect(quickAmounts({ kind: 'amount', target: 20, unit: 'pages' }, 0)).toEqual([5, 10, 20]);
    expect(quickAmounts({ kind: 'minutes', target: 30, unit: 'min' }, 0)).toEqual([5, 10, 15, 30]);
  });
});
