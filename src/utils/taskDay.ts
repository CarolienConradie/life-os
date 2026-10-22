import type { ISODateString, Task, TaskLogEntry } from '@/types';

import { localDayOf, todayISO, toISODate } from './date.ts';
import { resolveOccurrence } from './recurrence.ts';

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
 * Finished on `date` — the day the work *belonged to*, not the day it was ticked.
 *
 * Broader than `isTaskCompletedOn`, which only reads the occurrence log: this
 * also counts a one-off task's `completedAt`, and an occurrence ticked ahead of
 * time.
 *
 * What it deliberately does **not** count is a catch-up. Ticking off yesterday's
 * overdue task is yesterday's work finished late, so it files under yesterday
 * everywhere — history, the Completed list, and this bucket. Counting it here
 * too padded today's done list with work today never held, and (worse) hid the
 * occurrence that had just rolled onto today behind the row it had settled.
 */
export function isTaskDoneOn(task: Task, date: ISODateString = todayISO()): boolean {
  if (doneEntryOn(task, date)) return true;
  if (!task.completed || !task.completedAt) return false;
  // A one-off has no occurrence log to file itself under, so apply the rule
  // history applies (`buildLogByDate`): it counts for the day it was due when it
  // was ticked late, and otherwise for the day it was ticked.
  const tickedOn = toISODate(new Date(task.completedAt));
  const due = task.dueDate;
  return (due && due < tickedOn ? due : tickedOn) === date;
}

/**
 * Every occurrence-log entry that makes a repeating task done on `date`: the
 * day's own, and any later occurrence ticked ahead on it. All of them are what
 * an un-tick on `date` clears.
 *
 * All, not the first. A ticked row whose tap ticked the *next* day instead of
 * un-ticking (fixed on 15 Oct) left a task with five future days ticked that
 * morning; clearing one per tap left it ticked through four more taps — a box
 * that would not uncheck.
 */
export function doneEntriesOn(task: Task, date: ISODateString = todayISO()): TaskLogEntry[] {
  return (task.completionLog ?? [])
    .filter(
      (e) =>
        e.status === 'completed' &&
        (e.date === date ||
          // Ticked on `date` for an occurrence scheduled later — done ahead of
          // time, and it is `date` that holds the doing. An entry dated
          // *earlier* is a catch-up and belongs to its own day.
          (e.date > date &&
            !!e.completedAt &&
            toISODate(new Date(e.completedAt)) === date &&
            !owesOn(task, date))),
    )
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Whether an occurrence is still owed on or before `date`: the series' next
 * pending date has not passed it.
 *
 * Work done ahead counts for the day it was done only when that day owed
 * nothing. Next Thursday ticked on a Monday whose own occurrence is still
 * waiting is Thursday's, decided early; reading it as Monday's doing would
 * file Monday as done while Monday's work sat untouched.
 */
function owesOn(task: Task, date: ISODateString): boolean {
  return !!task.dueDate && task.dueDate <= date;
}

/** The entry that makes a repeating task done on `date`, the day's own first. */
export function doneEntryOn(
  task: Task,
  date: ISODateString = todayISO(),
): TaskLogEntry | undefined {
  return doneEntriesOn(task, date)[0];
}

/**
 * A miss the roll-forward wrote while settling another occurrence: same moment,
 * a different day. Settling a weekly task that is two weeks behind files the
 * week in between as missed, timestamped now. That is bookkeeping, not a
 * decision made today, and reading it as one put a task just ticked off into
 * "set aside today".
 */
function isRollMiss(task: Task, entry: TaskLogEntry): boolean {
  return (
    entry.status === 'missed' &&
    !!task.completionLog?.some(
      (e) => e.status !== 'missed' && e.date !== entry.date && e.completedAt === entry.completedAt,
    )
  );
}

/**
 * The log entry that sets this task aside on `date`, if there is one.
 *
 * A skip is filed under the *occurrence's* date, so setting aside an occurrence
 * that was already overdue files the decision in the past. The row then answered
 * to no bucket at all — its due date had rolled forward so it was no longer
 * overdue, and today's log was empty so it was not set aside either — and a task
 * you had just made a decision about disappeared from the day you made it. So a
 * decision made on `date` about an earlier occurrence still shows on `date`.
 *
 * Unless the roll landed a fresh occurrence on `date` itself. Skipping
 * yesterday's daily task rolls it to today, and today is a new occurrence that
 * nobody has decided anything about: it belongs in the open list, not filed
 * under yesterday's decision. Deciding one occurrence must never silently decide
 * the next.
 *
 * The decision clause is likewise limited to occurrences due on or before
 * `date`: a future occurrence you skip in advance belongs to its own day.
 *
 * And a task done on `date` is done, whatever else was decided that day. Skip
 * yesterday's daily task in the morning, finish today's at lunch: the roll moved
 * the due date to tomorrow, so the clause above found the morning's skip again,
 * and the row you had just ticked read "Skipped" with an empty box. The buckets
 * already put done first; this keeps set aside and done from both claiming it.
 */
export function setAsideEntryOn(task: Task, date: ISODateString = todayISO()) {
  if (isTaskDoneOn(task, date)) return undefined;
  const onTheDay = task.completionLog?.find(
    (e) => (e.status === 'skipped' || e.status === 'missed') && e.date === date,
  );
  if (onTheDay) return onTheDay;
  // A newly-owed occurrence on `date` outranks a decision made about an older one.
  if (task.dueDate && task.dueDate <= date) return undefined;
  return task.completionLog?.find(
    (e) =>
      (e.status === 'skipped' || e.status === 'missed') &&
      e.date < date &&
      !!e.completedAt &&
      localDayOf(e.completedAt) === date &&
      !isRollMiss(task, e),
  );
}

/** Set aside on `date` — deliberately skipped, or owned as missed. */
export function isTaskSetAsideOn(task: Task, date: ISODateString = todayISO()): boolean {
  return !!setAsideEntryOn(task, date);
}

/**
 * Planned for `date` (migration 0065): on that day's list, without being due.
 * A plan for an earlier day that wasn't done is not carried forward as owed —
 * it isn't a deadline, so it doesn't go red; it's offered again when planning.
 */
export function isPlannedOn(task: Task, date: ISODateString = todayISO()): boolean {
  return !task.completed && !!task.plannedOn && task.plannedOn === date;
}

/**
 * Still waiting on `date`: due then or earlier, or planned for it; not
 * finished, not set aside.
 *
 * A same-day action closes the day off — completing today's occurrence of a
 * daily task rolls its due date to tomorrow, and nothing about that should put
 * it back in today's row. Settling an *earlier* occurrence does not: bringing an
 * overdue repeat current can land its next occurrence on today, and that one is
 * genuinely still owed.
 */
export function isTaskOpenOn(task: Task, date: ISODateString = todayISO()): boolean {
  if (task.completed) return false;
  if (isTaskDoneOn(task, date) || isTaskSetAsideOn(task, date)) return false;
  // Only an entry for `date` closes the day off. An entry dated earlier that
  // was written today is a catch-up or a late skip, and settling yesterday says
  // nothing about the occurrence now standing on today; one dated later is a
  // decision about that later day, made early, and leaves today's standing too.
  if (
    task.completionLog?.some(
      (e) => e.date === date && !!e.completedAt && localDayOf(e.completedAt) === date,
    )
  )
    return false;
  return owesOn(task, date) || isPlannedOn(task, date);
}

/** Handled either way — done or set aside. What the day-order comparators sink
 *  to the bottom of a list. */
export function isTaskHandledOn(task: Task, date: ISODateString = todayISO()): boolean {
  return isTaskDoneOn(task, date) || isTaskSetAsideOn(task, date);
}

/** Every task that belongs on `date`'s list, in its bucket. */
export function bucketTasksForDay(tasks: Task[], date: ISODateString = todayISO()): TaskDayBuckets {
  const buckets: TaskDayBuckets = { open: [], skipped: [], done: [] };
  for (const task of tasks) {
    if (isTaskDoneOn(task, date)) buckets.done.push(task);
    else if (isTaskSetAsideOn(task, date)) buckets.skipped.push(task);
    else if (isTaskOpenOn(task, date)) buckets.open.push(task);
  }
  return buckets;
}

/**
 * The occurrence a task's row stands for on `date`: the one done that day, the
 * one set aside that day, or the one still owed (its due date, which may be an
 * earlier day it is overdue from). Undefined for a task with none of these.
 *
 * Every surface that shows today's version of a task, or edits "only this
 * one", has to agree on which occurrence that is. Today's card read it as
 * today, the Tasks tab not at all, and the edit form as the series' next due
 * date — so an occurrence changed in one place read differently in the next.
 */
export function occurrenceOnDay(
  task: Task,
  date: ISODateString = todayISO(),
): ISODateString | undefined {
  const done = doneEntryOn(task, date);
  if (done) return done.date;
  const aside = setAsideEntryOn(task, date);
  if (aside) return aside.date;
  return task.dueDate;
}

/** The task as its row reads on `date`: its occurrence's override, if any,
 *  applied (`resolveOccurrence`). Same reference when there is none. */
export function taskAsOn(task: Task, date: ISODateString = todayISO()): Task {
  const occurrence = occurrenceOnDay(task, date);
  return occurrence ? resolveOccurrence(task, occurrence) : task;
}
