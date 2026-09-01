import type { ISODateString, Task } from '@/types';

import { todayISO } from './date';
// Set aside for today — skipped or missed. Both read as "handled, not done";
// the difference between excusing yourself and owning a miss belongs in the
// history, not in whether the row is still asking you for something.
import { isTaskSkippedOn } from './recurrence';

/**
 * One definition of "what is on today's list", shared by every surface.
 *
 * The Today card and the Tasks tab each had their own filter, and they
 * disagreed. The dashboard asked `dueDate <= today && nothing logged today`;
 * the Tasks tab asked `!completed && dueDate === today` and never looked at the
 * log at all. So a recurring task with *any* entry logged for today — a skip, a
 * miss, a catch-up completion filed under an earlier day — showed on one page
 * and not the other, which is not a rendering difference but two different
 * answers to the same question.
 *
 * The buckets below are that question, answered once:
 *
 *   **done** — finished today, whichever way today's finish is recorded.
 *   **skipped** — deliberately set aside for today, or logged as missed. Still
 *     on the list: a day you decided not to do something is a day that had a
 *     decision in it, and hiding it makes the list lie about what the day held.
 *   **open** — everything still waiting, due today or overdue.
 *
 * A task lands in exactly one bucket, and every surface reads the same three.
 */

export interface TaskDayBuckets {
  open: Task[];
  skipped: Task[];
  done: Task[];
}

/**
 * Finished today — however today's finish is recorded.
 *
 * Broader than `isTaskCompletedOn`, which only reads the occurrence log: this
 * also counts a catch-up ticked today and a one-off task's `completedAt`.
 *
 * Three shapes, all of which are "done today" to a reader: an occurrence logged
 * under today, an occurrence logged under an *earlier* day but ticked today (a
 * catch-up — yesterday's laundry counts for yesterday in the history and for
 * today on this screen), and a one-off task whose `completedAt` is today.
 */
export function isTaskDoneOn(task: Task, date: ISODateString = todayISO()): boolean {
  if (task.completionLog?.some((e) => e.date === date && e.status === 'completed')) return true;
  if (task.completionLog?.some((e) => e.status === 'completed' && e.completedAt?.startsWith(date)))
    return true;
  return !!task.completed && !!task.completedAt && task.completedAt.startsWith(date);
}

/**
 * Still waiting on `date`: due then or earlier, not finished, not set aside.
 *
 * `actionedToday` is folded in here — completing a recurring task rolls its due
 * date forward, which for a daily task lands on the same day, and without this
 * the next occurrence reappeared in the row you had just cleared.
 */
export function isTaskOpenOn(task: Task, date: ISODateString = todayISO()): boolean {
  if (task.completed) return false;
  if (isTaskDoneOn(task, date) || isTaskSkippedOn(task, date)) return false;
  if (task.completionLog?.some((e) => e.completedAt?.startsWith(date))) return false;
  return !!task.dueDate && task.dueDate <= date;
}

/** Handled either way — done or set aside. What the day-order comparators sink
 *  to the bottom of a list. */
export function isTaskHandledOn(task: Task, date: ISODateString = todayISO()): boolean {
  return isTaskDoneOn(task, date) || isTaskSkippedOn(task, date);
}

/** Every task that belongs on `date`'s list, in its bucket. */
export function bucketTasksForDay(tasks: Task[], date: ISODateString = todayISO()): TaskDayBuckets {
  const buckets: TaskDayBuckets = { open: [], skipped: [], done: [] };
  for (const task of tasks) {
    if (isTaskDoneOn(task, date)) buckets.done.push(task);
    else if (isTaskSkippedOn(task, date)) buckets.skipped.push(task);
    else if (isTaskOpenOn(task, date)) buckets.open.push(task);
  }
  return buckets;
}
