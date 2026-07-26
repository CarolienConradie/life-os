import { ISODateString, Task, TaskLogEntry, TaskRecurrence } from '@/types';

import { addDays, toISODate } from './date';

/**
 * Given a task's current due date and its recurrence rule, returns the next
 * occurrence's date. `none` returns the input unchanged (the caller decides
 * what that means). Used to "roll forward" a recurring task on completion.
 *
 * `anchorDay` is the *intended* day-of-month (1–31) for the monthly / quarterly
 * / yearly rules. It exists to stop the "31st permanently drifts to the 28th"
 * bug: without it, the next occurrence is computed from `from.getDate()`, so
 * once a Jan-31 task clamps to Feb 28 every later month is derived from 28 and
 * the original intent is lost. Feb 28 is ambiguous between 28/29/30/31, so
 * nothing derivable can recover it — the intended day must be carried
 * explicitly. With the anchor, Jan 31 → Feb 28 → Mar 31 → Apr 30 → May 31.
 *
 * Falls back to `from`'s day when no anchor is supplied (legacy tasks and the
 * non-monthly rules, which ignore it).
 */
export function nextOccurrence(
  from: ISODateString,
  recurrence: TaskRecurrence,
  recurrenceDays?: number[],
  anchorDay?: number,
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
    case 'monthly':
      return addMonthsClamped(from, 1, anchorDay);
    case 'quarterly':
      return addMonthsClamped(from, 3, anchorDay);
    case 'yearly':
      return addMonthsClamped(from, 12, anchorDay);
    default:
      return from;
  }
}

/**
 * Advance `from` by `months`, landing on `anchorDay` (default: `from`'s day)
 * clamped to the last valid day of the target month — so the 31st becomes the
 * 30th/28th in shorter months without spilling into the next one, and recovers
 * the original day in longer months.
 */
function addMonthsClamped(from: ISODateString, months: number, anchorDay?: number): ISODateString {
  const d = new Date(`${from}T00:00:00`);
  const targetDay = anchorDay ?? d.getDate();
  const y = d.getFullYear();
  const m = d.getMonth();
  // `new Date(y, m + months + 1, 0)` = last day of the target month.
  const lastDayOfTargetMonth = new Date(y, m + months + 1, 0).getDate();
  return toISODate(new Date(y, m + months, Math.min(targetDay, lastDayOfTargetMonth)));
}

/** The intended day-of-month anchor for a monthly/quarterly/yearly recurrence,
 *  captured from the due date the user picked. `undefined` for other rules. */
export function anchorDayFor(
  recurrence: TaskRecurrence,
  dueDate?: ISODateString,
): number | undefined {
  if (!dueDate) return undefined;
  if (recurrence !== 'monthly' && recurrence !== 'quarterly' && recurrence !== 'yearly') {
    return undefined;
  }
  return new Date(`${dueDate}T00:00:00`).getDate();
}

export function isRecurring(recurrence: TaskRecurrence): boolean {
  return recurrence !== 'none';
}

// ── Occurrence generation ────────────────────────────────────────────────────

export interface TaskOccurrence {
  task: Task;
  date: ISODateString;
  log?: TaskLogEntry;
  /** Unique key for rendering, e.g. "task-{id}-{date}" */
  key: string;
}

/**
 * Generate N future occurrences of a recurring task starting from its current
 * `dueDate`. Each occurrence includes the matching log entry (if any).
 * Returns an empty array for non-recurring tasks.
 */
export function generateOccurrences(task: Task, count = 14): TaskOccurrence[] {
  if (!isRecurring(task.recurrence) || !task.dueDate) return [];

  const result: TaskOccurrence[] = [];
  let cursor = task.dueDate;

  for (let i = 0; i < count; i++) {
    const log = logForDate(task, cursor);
    result.push({
      task,
      date: cursor,
      log,
      key: `${task.id}-${cursor}`,
    });
    cursor = nextOccurrence(cursor, task.recurrence, task.recurrenceDays, task.recurrenceAnchorDay);
  }
  return result;
}

/** Get the log entry for a specific date, if one exists. */
export function logForDate(task: Task, date: ISODateString): TaskLogEntry | undefined {
  return task.completionLog?.find((e) => e.date === date);
}

/** True if the task has a completed log entry for the given date. */
export function isTaskCompletedOn(task: Task, date: ISODateString): boolean {
  const log = logForDate(task, date);
  return log?.status === 'completed';
}

/** True if the task has a skipped or missed log entry for the given date. */
export function isTaskSkippedOn(task: Task, date: ISODateString): boolean {
  const log = logForDate(task, date);
  return log?.status === 'skipped' || log?.status === 'missed';
}
