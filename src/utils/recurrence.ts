import type { ISODateString, Task, TaskLogEntry, TaskRecurrence } from '@/types';

import { addDays, todayISO } from './date.ts';
import { nextDueDate } from './schedule.ts';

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

// Occurrence generation

export interface TaskOccurrence {
  task: Task;
  date: ISODateString;
  log?: TaskLogEntry;
  /** Unique key for rendering, e.g. "task-{id}-{date}" */
  key: string;
  /** Today's done row on the Tasks tab: a tap un-ticks the day, everything
   *  that made it done today, not only this one occurrence. */
  doneToday?: boolean;
}

/** Safety cap on occurrence expansion — a daily task across a multi-year window,
 *  or a guard against a degenerate rule that never advances. */
const MAX_OCCURRENCE_STEPS = 800;

/**
 * Future occurrences of a recurring task within `windowDays` of today.
 *
 * Anchored to the present, not to a fixed count:
 *   - it fast-forwards past occurrences that already happened, so a task whose
 *     `dueDate` is weeks in the past still surfaces its upcoming occurrences
 *     (a fixed-count expansion from a stale due date produced only past dates,
 *     which then filtered out to nothing);
 *   - it stops at a uniform day horizon regardless of cadence, so a monthly task
 *     yields one or two rows rather than 30 (≈2.5 years) of clutter.
 *
 * Each occurrence includes the matching log entry (if any). Returns an empty
 * array for non-recurring or undated tasks.
 */
export function futureOccurrences(task: Task, windowDays: number): TaskOccurrence[] {
  // A repeat that has ended (0067) has nothing more to come.
  if (!isRecurring(task.recurrence) || !task.dueDate || task.completed) return [];

  const today = todayISO();
  const horizon = addDays(today, windowDays);
  const result: TaskOccurrence[] = [];
  let cursor = task.dueDate;
  // For a repeat that ends after N times: those logged before the pending one.
  const loggedBefore = (task.completionLog ?? []).filter((e) => e.date < cursor).length;

  for (let steps = 0; steps < MAX_OCCURRENCE_STEPS && cursor <= horizon; steps += 1) {
    if (cursor > today) {
      result.push({
        task,
        date: cursor,
        log: logForDate(task, cursor),
        key: `${task.id}-${cursor}`,
      });
    }
    // Through the rule engine (0067): an "every!" repeat is projected as if
    // each were done on its day.
    const next = nextDueDate(task, cursor, { logged: loggedBefore + steps + 1 });
    // A rule that can't advance (e.g. custom with no selected days) returns its
    // input, and one that has ended returns null — stop either way.
    if (next === null || next === cursor) break;
    cursor = next;
  }
  return result;
}

/**
 * The task as it applies on a given date, with any per-occurrence override
 * merged in.
 *
 * Every surface that renders one occurrence of a recurring task must read
 * through this — otherwise an occurrence edited to a different time or title
 * would keep showing the series' values. Non-recurring tasks and dates with no
 * override return the task unchanged (same reference, so memoised consumers
 * don't re-render).
 */
export function resolveOccurrence(task: Task, date: ISODateString): Task {
  const patch = task.overrides?.[date];
  if (!patch) return task;
  return { ...task, ...patch };
}

/** Get the log entry for a specific date, if one exists. */
export function logForDate(task: Task, date: ISODateString): TaskLogEntry | undefined {
  return task.completionLog?.find((e) => e.date === date);
}

/**
 * Whether a recurring task has an occurrence on `date`. Walks the recurrence
 * grid forward from the task's current due date, so it answers "does this
 * repeat land on that day?" — used to place recurring tasks on the timeline.
 * Returns false for non-recurring or undated tasks, and for dates before the
 * task's due date.
 */
export function occursOn(task: Task, date: ISODateString): boolean {
  if (!isRecurring(task.recurrence) || !task.dueDate || task.completed) return false;
  if (date < task.dueDate) return false;
  let cursor = task.dueDate;
  const loggedBefore = (task.completionLog ?? []).filter((e) => e.date < cursor).length;
  for (let guard = 0; guard < 800 && cursor < date; guard += 1) {
    const next = nextDueDate(task, cursor, { logged: loggedBefore + guard + 1 });
    // A degenerate rule that can't advance, or a repeat that has ended.
    if (next === null || next === cursor) return false;
    cursor = next;
  }
  return cursor === date;
}
