import type { ISODateString, Task, TaskRecurrence } from '@/types';

import { addDays, todayISO } from './date';
import { anchorDayFor, futureOccurrences, isRecurring } from './recurrence';
import { nextDueDate } from './schedule';

function mkRec(over: Partial<Task> = {}): Task {
  return {
    id: 'r',
    userId: 'u',
    title: 'Recurring',
    category: 'personal',
    priority: 'none',
    recurrence: 'daily',
    completed: false,
    completedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

/** One step of a preset repeat, taken from the task's due date as the app does. */
function step(
  from: ISODateString,
  recurrence: TaskRecurrence,
  recurrenceDays?: number[],
  recurrenceAnchorDay?: number,
): ISODateString | null {
  return nextDueDate(
    mkRec({
      recurrence,
      dueDate: from,
      ...(recurrenceDays && { recurrenceDays }),
      ...(recurrenceAnchorDay && { recurrenceAnchorDay }),
    }),
    from,
  );
}

describe('a preset repeat', () => {
  it('daily advances by 1 day', () => {
    expect(step('2026-06-01', 'daily')).toBe('2026-06-02');
  });

  it('weekly advances by 7 days', () => {
    expect(step('2026-06-01', 'weekly')).toBe('2026-06-08');
  });

  it('biweekly advances by 14 days', () => {
    expect(step('2026-06-01', 'biweekly')).toBe('2026-06-15');
  });

  it('monthly preserves day of month', () => {
    expect(step('2026-06-15', 'monthly')).toBe('2026-07-15');
  });

  it('monthly clamps to last day when next month is shorter', () => {
    expect(step('2026-01-31', 'monthly')).toBe('2026-02-28');
  });

  it('quarterly advances by 3 months', () => {
    expect(step('2026-06-15', 'quarterly')).toBe('2026-09-15');
  });

  it('yearly advances by 1 year', () => {
    expect(step('2026-06-15', 'yearly')).toBe('2027-06-15');
  });

  it('yearly clamps Feb 29 to Feb 28 in a non-leap year', () => {
    // 2028 is a leap year, 2029 is not — Feb 29 must not spill into March.
    expect(step('2028-02-29', 'yearly')).toBe('2029-02-28');
  });

  it('monthly clamps the 31st to the last day of a shorter month', () => {
    // Jan 31 → Feb 28 (2027 is not a leap year), not March 3.
    expect(step('2027-01-31', 'monthly')).toBe('2027-02-28');
  });

  it('quarterly clamps to the last valid day of the target month', () => {
    // Nov 30 + 3 months → Feb 28/29, not March 2.
    expect(step('2026-11-30', 'quarterly')).toBe('2027-02-28');
  });

  it('weekdays skips Saturday and Sunday', () => {
    // 2026-06-05 is a Friday → next weekday should be Monday 2026-06-08
    expect(step('2026-06-05', 'weekdays')).toBe('2026-06-08');
  });

  it('weekdays from Friday to Monday', () => {
    expect(step('2026-06-04', 'weekdays')).toBe('2026-06-05');
  });

  it('custom with specific days advances to the next matching day', () => {
    // 2026-06-01 is Monday → next Mon/Wed/Fri should be Wed 2026-06-03
    expect(step('2026-06-01', 'custom', [1, 3, 5])).toBe('2026-06-03');
  });

  it('custom with empty recurrenceDays returns input unchanged', () => {
    expect(step('2026-06-01', 'custom', [])).toBe('2026-06-01');
  });

  it('custom with undefined recurrenceDays returns input unchanged', () => {
    expect(step('2026-06-01', 'custom')).toBe('2026-06-01');
  });

  it('none returns the input unchanged', () => {
    expect(step('2026-06-01', 'none')).toBe('2026-06-01');
  });

  it('handles year boundary', () => {
    expect(step('2026-12-31', 'daily')).toBe('2027-01-01');
  });
});

describe('day-of-month anchor (no drift)', () => {
  it('a 31st-of-the-month task recovers to the 31st after short months', () => {
    // The whole point: without the anchor this permanently sticks at the 28th
    // once it passes February.
    const anchor = 31;
    let d = '2026-01-31';
    const seq = [d];
    for (let i = 0; i < 6; i++) {
      d = step(d, 'monthly', undefined, anchor)!;
      seq.push(d);
    }
    expect(seq).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
      '2026-06-30',
      '2026-07-31',
    ]);
  });

  it('a 30th anchor lands on the 30th (not the last day) in longer months', () => {
    // Distinguishes 30 from 31: after Feb clamps both to 28, only the anchor
    // tells them apart.
    expect(step('2026-02-28', 'monthly', undefined, 30)).toBe('2026-03-30');
    expect(step('2026-02-28', 'monthly', undefined, 31)).toBe('2026-03-31');
  });

  it('without an anchor, falls back to the from-date day (legacy drift)', () => {
    // Documents the old behaviour the anchor fixes: 28 in, 28 out.
    expect(step('2026-02-28', 'monthly')).toBe('2026-03-28');
  });

  it('quarterly clamps to the anchor across the quarter', () => {
    expect(step('2026-11-30', 'quarterly', undefined, 31)).toBe('2027-02-28');
    expect(step('2027-02-28', 'quarterly', undefined, 31)).toBe('2027-05-31');
  });

  it('yearly clamps a Feb-29 anchor to Feb 28 in non-leap years then recovers', () => {
    // 2028 leap → 2029 non-leap (Feb 28) → 2030 non-leap (Feb 28) …
    expect(step('2028-02-29', 'yearly', undefined, 29)).toBe('2029-02-28');
    // …and back to Feb 29 at the next leap year.
    expect(step('2031-02-28', 'yearly', undefined, 29)).toBe('2032-02-29');
  });
});

describe('anchorDayFor', () => {
  it('captures the day-of-month for monthly/quarterly/yearly', () => {
    expect(anchorDayFor('monthly', '2026-01-31')).toBe(31);
    expect(anchorDayFor('quarterly', '2026-11-30')).toBe(30);
    expect(anchorDayFor('yearly', '2028-02-29')).toBe(29);
  });

  it('is undefined for rules that do not use it', () => {
    expect(anchorDayFor('daily', '2026-01-31')).toBeUndefined();
    expect(anchorDayFor('weekly', '2026-01-31')).toBeUndefined();
    expect(anchorDayFor('custom', '2026-01-31')).toBeUndefined();
    expect(anchorDayFor('monthly', undefined)).toBeUndefined();
  });
});

describe('isRecurring', () => {
  it('returns false for none', () => {
    expect(isRecurring('none')).toBe(false);
  });

  it('returns true for all other types', () => {
    expect(isRecurring('daily')).toBe(true);
    expect(isRecurring('weekly')).toBe(true);
    expect(isRecurring('biweekly')).toBe(true);
    expect(isRecurring('weekdays')).toBe(true);
    expect(isRecurring('custom')).toBe(true);
    expect(isRecurring('monthly')).toBe(true);
    expect(isRecurring('quarterly')).toBe(true);
    expect(isRecurring('yearly')).toBe(true);
  });
});

describe('futureOccurrences', () => {
  it('still surfaces upcoming occurrences when the due date is far in the past', () => {
    // The bug: a fixed-count expansion from a stale due date produced only past
    // dates, which filtered out to nothing. Anchored to today, it must not.
    const t = mkRec({ dueDate: addDays(todayISO(), -40), recurrence: 'daily' });
    const occs = futureOccurrences(t, 45);
    expect(occs.length).toBeGreaterThan(0);
    expect(occs.every((o) => o.date > todayISO())).toBe(true);
    expect(occs[0]!.date).toBe(addDays(todayISO(), 1));
  });

  it('applies a uniform day window regardless of cadence', () => {
    const dom = new Date(`${todayISO()}T00:00:00`).getDate();
    const daily = futureOccurrences(mkRec({ dueDate: todayISO(), recurrence: 'daily' }), 45);
    const monthly = futureOccurrences(
      mkRec({ dueDate: todayISO(), recurrence: 'monthly', recurrenceAnchorDay: dom }),
      45,
    );
    expect(daily.length).toBeGreaterThan(30);
    expect(monthly.length).toBeLessThanOrEqual(2);
  });

  it('returns nothing for non-recurring or undated tasks', () => {
    expect(futureOccurrences(mkRec({ recurrence: 'none', dueDate: todayISO() }), 45)).toEqual([]);
    expect(futureOccurrences(mkRec({ recurrence: 'daily', dueDate: undefined }), 45)).toEqual([]);
  });

  it('does not spin on a custom rule with no selected days', () => {
    const t = mkRec({ recurrence: 'custom', recurrenceDays: [], dueDate: addDays(todayISO(), -5) });
    expect(() => futureOccurrences(t, 45)).not.toThrow();
    expect(futureOccurrences(t, 45)).toEqual([]);
  });
});
