import type { HabitCadence } from '@/types';

import { cadenceLabel, timesLabel } from './habits';

/** Every schedule, in words — and no schedule called "Daily" that isn't. */
describe('cadenceLabel', () => {
  const label = (cadence: HabitCadence, over: Record<string, unknown> = {}) =>
    cadenceLabel({ cadence, ...over });

  it('names each cadence for what it is', () => {
    expect(label('daily')).toBe('Every day');
    expect(label('specificDays', { scheduleDays: [1, 3, 5] })).toBe('Mon, Wed, Fri');
    expect(label('specificDays', { scheduleDays: [0, 6] })).toBe('Weekends');
    expect(label('specificDays', { scheduleDays: [5, 4, 3, 2, 1] })).toBe('Weekdays');
    expect(label('specificDays', { scheduleDays: [0, 1, 2, 3, 4, 5, 6] })).toBe('Every day');
    expect(label('interval', { intervalDays: 2 })).toBe('Every 2 days');
    expect(label('monthly', { monthDay: 15 })).toBe('Monthly, on the 15th');
    expect(label('nthWeekday', { nthWeek: -1, nthWeekday: 0 })).toBe(
      'The last Sunday of the month',
    );
    expect(label('nthWeekday', { nthWeek: 2, nthWeekday: 1 })).toBe('The 2nd Monday of the month');
  });

  it('puts a weekly target in the schedule, with its unit when it has one', () => {
    expect(label('weekly', { targetPerPeriod: 1 })).toBe('Once a week');
    expect(label('weekly', { targetPerPeriod: 3 })).toBe('3× a week');
    expect(label('weekly', { targetPerPeriod: 3, unit: 'walks' })).toBe('3 walks a week');
  });

  it('orders ordinals correctly past the teens', () => {
    expect(label('monthly', { monthDay: 1 })).toBe('Monthly, on the 1st');
    expect(label('monthly', { monthDay: 11 })).toBe('Monthly, on the 11th');
    expect(label('monthly', { monthDay: 22 })).toBe('Monthly, on the 22nd');
  });
});

describe('timesLabel', () => {
  it('says nothing for once a day, or for a weekly habit', () => {
    expect(timesLabel({ cadence: 'daily', targetPerPeriod: 1 })).toBeNull();
    expect(timesLabel({ cadence: 'weekly', targetPerPeriod: 3 })).toBeNull();
  });

  it('says "a day" only where every day is the period', () => {
    expect(timesLabel({ cadence: 'daily', targetPerPeriod: 8, unit: 'glasses' })).toBe(
      '8 glasses a day',
    );
    // A monthly target is counted on its one due day, not across the month.
    expect(timesLabel({ cadence: 'monthly', targetPerPeriod: 3 })).toBe('3× each time');
  });
});
