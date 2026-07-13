import { ISODateString, TaskRecurrence } from '@/types';

import { addDays, toISODate } from './date';

/**
 * Given a task's current due date and its recurrence rule, returns the next
 * occurrence's date. `none` returns the input unchanged (the caller decides
 * what that means). Used to "roll forward" a recurring task on completion.
 */
export function nextOccurrence(
  from: ISODateString,
  recurrence: TaskRecurrence,
  recurrenceDays?: number[],
): ISODateString {
  switch (recurrence) {
    case 'daily':
      return addDays(from, 1);
    case 'weekly':
      return addDays(from, 7);
    case 'biweekly':
      return addDays(from, 14);
    case 'weekdays': {
      let next = addDays(from, 1);
      // Skip Saturday (6) and Sunday (0).
      for (let guard = 0; guard < 7; guard += 1) {
        const day = new Date(`${next}T00:00:00`).getDay();
        if (day !== 0 && day !== 6) break;
        next = addDays(next, 1);
      }
      return next;
    }
    case 'custom': {
      // Advance day-by-day until we land on one of the selected weekdays.
      // Empty/undefined recurrenceDays → treat as no recurrence, return input.
      if (!recurrenceDays || recurrenceDays.length === 0) return from;
      let next = addDays(from, 1);
      for (let guard = 0; guard < 8; guard += 1) {
        const day = new Date(`${next}T00:00:00`).getDay();
        if (recurrenceDays.includes(day)) return next;
        next = addDays(next, 1);
      }
      return next;
    }
    case 'monthly': {
      const d = new Date(`${from}T00:00:00`);
      const targetDay = d.getDate();
      const y = d.getFullYear();
      const m = d.getMonth();
      const lastDayOfNextMonth = new Date(y, m + 2, 0).getDate();
      const next = new Date(y, m + 1, Math.min(targetDay, lastDayOfNextMonth));
      return toISODate(next);
    }
    case 'quarterly': {
      const d = new Date(`${from}T00:00:00`);
      const targetDay = d.getDate();
      const y = d.getFullYear();
      const m = d.getMonth();
      const lastDay = new Date(y, m + 4, 0).getDate();
      return toISODate(new Date(y, m + 3, Math.min(targetDay, lastDay)));
    }
    case 'yearly': {
      const d = new Date(`${from}T00:00:00`);
      return toISODate(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()));
    }
    default:
      return from;
  }
}

export function isRecurring(recurrence: TaskRecurrence): boolean {
  return recurrence !== 'none';
}
