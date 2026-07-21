import { ISODateString, Task, TaskLogEntry, TaskRecurrence } from '@/types';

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
      const y = d.getFullYear() + 1;
      const m = d.getMonth();
      // Clamp to the last valid day, consistent with monthly/quarterly: a
      // Feb-29 yearly task must land on Feb 28 in a non-leap year, not spill
      // over into March (which is what `new Date(y, 1, 29)` does).
      const lastDay = new Date(y, m + 1, 0).getDate();
      return toISODate(new Date(y, m, Math.min(d.getDate(), lastDay)));
    }
    default:
      return from;
  }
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
    cursor = nextOccurrence(cursor, task.recurrence, task.recurrenceDays);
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
