import type { RecurrenceRule, Task, TaskRecurrence } from '@/types';

import { nextOccurrence } from './recurrence';
import {
  firstRuleDate,
  isMonthDay,
  isNthWeekday,
  nextDueDate,
  nextRuleDate,
  presetFor,
  repeatsEveryDay,
  ruleMatches,
  ruleOf,
} from './schedule';

const rule = (over: Partial<RecurrenceRule>): RecurrenceRule => ({
  freq: 'day',
  every: 1,
  start: '2026-10-21',
  ...over,
});

const task = (over: Partial<Task>): Task =>
  ({
    id: 't',
    userId: 'u',
    title: 'T',
    category: 'personal',
    priority: 'none',
    recurrence: 'daily',
    dueDate: '2026-10-21',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;

/** The rule's days from its start, `n` of them. */
const run = (r: RecurrenceRule, n: number) => {
  const out: string[] = [];
  let d = firstRuleDate(r);
  while (d && out.length < n) {
    out.push(d);
    d = nextRuleDate(r, d);
  }
  return out;
};

describe('shared day matchers', () => {
  it('clamps a day of the month to a short month, and -1 is the last day', () => {
    expect(isMonthDay('2027-02-28', 31)).toBe(true);
    expect(isMonthDay('2027-02-27', 31)).toBe(false);
    expect(isMonthDay('2026-04-30', -1)).toBe(true);
  });

  it('finds the nth weekday, and the last one', () => {
    expect(isNthWeekday('2026-11-10', 2, 2)).toBe(true); // 2nd Tuesday
    expect(isNthWeekday('2026-11-17', 2, 2)).toBe(false);
    expect(isNthWeekday('2026-10-30', -1, 5)).toBe(true); // last Friday
    expect(isNthWeekday('2026-10-23', -1, 5)).toBe(false);
  });
});

describe('rules', () => {
  it('every 3 days from its start', () => {
    expect(run(rule({ every: 3 }), 3)).toEqual(['2026-10-21', '2026-10-24', '2026-10-27']);
  });

  it('every 2 weeks on Tue and Thu, counted in weeks from its start', () => {
    expect(run(rule({ freq: 'week', every: 2, weekdays: [2, 4], start: '2026-10-20' }), 4)).toEqual(
      ['2026-10-20', '2026-10-22', '2026-11-03', '2026-11-05'],
    );
  });

  it('monthly on the 31st, landing on a short month’s last day and back', () => {
    expect(run(rule({ freq: 'month', monthDay: 31, start: '2027-01-31' }), 4)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('monthly on the last day, and on the 2nd Tuesday', () => {
    expect(run(rule({ freq: 'month', monthDay: -1, start: '2026-10-31' }), 3)).toEqual([
      '2026-10-31',
      '2026-11-30',
      '2026-12-31',
    ]);
    expect(run(rule({ freq: 'month', nth: 2, weekday: 2, start: '2026-10-21' }), 3)).toEqual([
      '2026-11-10',
      '2026-12-08',
      '2027-01-12',
    ]);
  });

  it('every 2 months on the last Friday', () => {
    expect(
      run(rule({ freq: 'month', every: 2, nth: -1, weekday: 5, start: '2026-10-30' }), 3),
    ).toEqual(['2026-10-30', '2026-12-25', '2027-02-26']);
  });

  it('yearly, in its start’s month', () => {
    expect(run(rule({ freq: 'year', start: '2028-02-29' }), 3)).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
    ]);
  });

  it('stops at its last day', () => {
    expect(run(rule({ every: 7, until: '2026-11-04' }), 9)).toEqual([
      '2026-10-21',
      '2026-10-28',
      '2026-11-04',
    ]);
    expect(nextRuleDate(rule({ until: '2026-10-21' }), '2026-10-21')).toBeNull();
    expect(ruleMatches(rule({}), '2026-10-20')).toBe(false);
  });
});

describe('a task’s repeat', () => {
  it('reads every preset as a rule that steps exactly as the presets did', () => {
    // Each as the app makes them: the anchor is the due date's day, or the
    // day a short month clamped it from.
    const cases: [TaskRecurrence, string, number[]?, number?][] = [
      ['daily', '2026-10-21'],
      ['weekdays', '2026-10-24'],
      ['weekly', '2026-10-21'],
      ['biweekly', '2028-02-29'],
      ['custom', '2026-10-21', [1, 3, 5]],
      ['custom', '2026-10-25', [0, 6]],
      ['monthly', '2026-01-31', undefined, 31],
      ['monthly', '2027-02-28', undefined, 31],
      ['monthly', '2026-10-21', undefined, 21],
      ['quarterly', '2026-11-30', undefined, 30],
      ['quarterly', '2026-05-31', undefined, 31],
      ['yearly', '2028-02-29', undefined, 29],
    ];
    for (const [recurrence, due, days, anchor] of cases) {
      let legacy = due;
      let now = due;
      for (let i = 0; i < 40; i += 1) {
        legacy = nextOccurrence(legacy, recurrence, days, anchor);
        const t = task({
          recurrence,
          recurrenceDays: days,
          recurrenceAnchorDay: anchor,
          dueDate: now,
        });
        now = nextDueDate(t, now)!;
        expect([recurrence, due, i, now]).toEqual([recurrence, due, i, legacy]);
      }
    }
  });

  it('can’t advance chosen days with none chosen, as before', () => {
    const t = task({ recurrence: 'custom', recurrenceDays: [] });
    expect(ruleOf(t)).toBeUndefined();
    expect(nextDueDate(t, '2026-10-21')).toBe('2026-10-21');
  });

  it('counts "every!" from the day it was done', () => {
    const t = task({
      recurrence: 'biweekly',
      recurrenceRule: rule({ freq: 'week', every: 2, fromDone: true, start: '2026-10-01' }),
    });
    expect(nextDueDate(t, '2026-10-15', { doneOn: '2026-10-21' })).toBe('2026-11-04');
  });

  it('ends after a number of times', () => {
    const t = task({ recurrenceRule: rule({ count: 3 }) });
    expect(nextDueDate(t, '2026-10-22', { logged: 2 })).toBe('2026-10-23');
    expect(nextDueDate(t, '2026-10-23', { logged: 3 })).toBeNull();
  });
});

describe('presetFor', () => {
  it('writes the nearest preset beside a rule', () => {
    expect(presetFor(rule({ every: 3 }))).toEqual({ recurrence: 'daily' });
    expect(presetFor(rule({ freq: 'week', weekdays: [1, 2, 3, 4, 5] }))).toEqual({
      recurrence: 'weekdays',
    });
    expect(presetFor(rule({ freq: 'week', every: 2, weekdays: [3] }))).toEqual({
      recurrence: 'biweekly',
    });
    expect(presetFor(rule({ freq: 'week', weekdays: [1, 4] }))).toEqual({
      recurrence: 'custom',
      recurrenceDays: [1, 4],
    });
    expect(presetFor(rule({ freq: 'month', monthDay: -1 }))).toEqual({
      recurrence: 'monthly',
      recurrenceAnchorDay: 31,
    });
    expect(presetFor(rule({ freq: 'month', every: 3, nth: 2, weekday: 2 }))).toEqual({
      recurrence: 'quarterly',
    });
  });
});

describe('repeatsEveryDay', () => {
  it('is daily or every weekday by the rule, not the preset beside it', () => {
    expect(repeatsEveryDay(task({ recurrence: 'daily' }))).toBe(true);
    expect(repeatsEveryDay(task({ recurrence: 'weekdays' }))).toBe(true);
    expect(repeatsEveryDay(task({ recurrence: 'daily', recurrenceRule: rule({ every: 3 }) }))).toBe(
      false,
    );
    expect(repeatsEveryDay(task({ recurrence: 'weekly' }))).toBe(false);
  });
});
