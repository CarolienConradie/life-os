import type { ISODateString, Task, TaskLogEntry } from '@/types';

import { anchorDayFor, isRecurring } from './recurrence';
import { nextDueDate, ruleOf } from './schedule';

/**
 * How many days one settling can step over: a daily task untouched for a year.
 * At 60, a daily task left for longer was still overdue after being done.
 */
const MAX_ROLL_GUARD = 400;

/** The task with its day-of-month anchor filled in, for a preset that predates
 *  the anchor, so its repeat reads from the intended day, not a clamped one. */
export const withAnchor = (task: Task, anchor: number | undefined): Task =>
  task.recurrenceAnchorDay === undefined && anchor !== undefined
    ? { ...task, recurrenceAnchorDay: anchor }
    : task;

/**
 * Advance a recurring task to the first occurrence it still owes, marking every
 * scheduled occurrence that passed unlogged as an owned miss.
 *
 * `log` is mutated in place; the new due date is returned.
 *
 * What "still owes" means, and why it is not "the next one"
 *
 * A repeating task is a cadence, not a backlog. Missing Monday, Tuesday and
 * Wednesday of a daily task does not mean three sessions are owed: it means
 * three days went by. So actioning one occurrence rolls all the way to the
 * present rather than one period at a time, and the days in between are
 * recorded as misses rather than quietly deleted or left pending.
 *
 * Completing already did this ("one tap brings the task current no matter how
 * far behind it is"); skipping had its own loop that only stepped past dates
 * already in the log, so skipping a task that was three days behind left it two
 * days behind and still overdue. Two paths, one rule, one implementation.
 *
 * An occurrence in the future is left alone: it starts past `today`, so the
 * first step lands beyond the present and nothing is marked missed. Skipping
 * next week is a statement about next week.
 */
export function advanceToPending(
  log: TaskLogEntry[],
  from: ISODateString,
  task: Task,
  today: ISODateString,
  now: string,
): ISODateString | null {
  // "Every!" (0067): one occurrence at a time, the next counted from today,
  // when it was done or set aside, so nothing in between was ever owed.
  if (ruleOf(task)?.fromDone) {
    return nextDueDate(task, from, { doneOn: today, logged: log.length });
  }
  let cursor = from;
  for (let guard = 0; guard < MAX_ROLL_GUARD; guard += 1) {
    const next = nextDueDate(task, cursor, { logged: log.length });
    if (next === null) return null; // the repeat has ended
    if (next === cursor) break; // degenerate rule that can't advance
    cursor = next;
    // Already decided: keep going, whichever way it was decided.
    if (log.some((e) => e.date === cursor)) continue;
    // Scheduled, unlogged, and the day is gone: an owned miss.
    if (cursor < today) {
      log.push({ date: cursor, status: 'missed', completedAt: now });
      continue;
    }
    break; // the first occurrence still genuinely pending
  }
  return cursor;
}

/**
 * What settling one day of a repeating task changes: `entry` in its log, and
 * the series rolled on to the next day it owes.
 */
export function settleOccurrence(
  task: Task,
  entry: TaskLogEntry,
  today: ISODateString,
): Partial<Task> {
  const { date, completedAt: now } = entry;
  // Replace existing log for same date, or append.
  const log = task.completionLog ?? [];
  const idx = log.findIndex((e) => e.date === date);
  const nextLog = idx >= 0 ? [...log.slice(0, idx), entry, ...log.slice(idx + 1)] : [...log, entry];

  // Roll clamping to the intended day-of-month, not the previous (possibly
  // clamped) due date. Legacy tasks created before the anchor existed derive
  // one from their current due date: the best we can do without the original
  // day, and it's persisted below so it can't drift further.
  const anchor = task.recurrenceAnchorDay ?? anchorDayFor(task.recurrence, task.dueDate ?? date);

  const patch: Partial<Task> = { completionLog: nextLog, completed: false, completedAt: null };
  // A later occurrence decided ahead of one still owed, next Thursday
  // skipped from Upcoming while today's is waiting, is recorded on its own
  // day and moves nothing. Rolling from it used to carry the series past
  // today and every day in between, so they vanished with no entry at all.
  // The series steps over the decided day when it gets there:
  // `advanceToPending` passes dates already in the log.
  if (!task.dueDate || date <= task.dueDate) {
    // Same reconcile-to-the-present roll completing uses, see `advanceToPending`.
    const cursor = advanceToPending(nextLog, date, withAnchor(task, anchor), today, now);
    // A repeat that has ended (0067) is done, at its last occurrence.
    if (cursor === null) {
      patch.completed = true;
      patch.completedAt = now;
    } else patch.dueDate = cursor;
  }
  // Persist a backfilled anchor so it's captured once, not re-derived from a
  // clamped date on the next roll.
  if (task.recurrenceAnchorDay === undefined && anchor !== undefined) {
    patch.recurrenceAnchorDay = anchor;
  }
  return patch;
}

/** Comes round at least once a week, so skipping one day of it loses little. */
function comesRoundWeekly(task: Task): boolean {
  const rule = ruleOf(task);
  if (!rule) return false;
  return rule.freq === 'day' ? rule.every <= 7 : rule.freq === 'week' && rule.every === 1;
}

/**
 * What Catch up does to an overdue task, or null when it leaves it be.
 *
 * A one-off moves to today. So does a repeat counted from when it was last done
 * ("every! 3 days"): it is still owed, and has no days of its own to keep.
 * Any other repeat keeps its days: the one that passed is skipped and the next
 * is due, which for a daily task is today.
 *
 * A monthly or yearly repeat stays overdue. Skipping the rent would put it out
 * of sight for a month. So does one whose last day this was: skipping that
 * would finish the task.
 */
export function catchUpPatch(
  task: Task,
  today: ISODateString,
  now: string,
): (Partial<Task> & { dueDate: ISODateString }) | null {
  const due = task.dueDate;
  if (!due || due >= today || task.completed) return null;
  if (!isRecurring(task.recurrence) || ruleOf(task)?.fromDone) return { dueDate: today };
  if (!comesRoundWeekly(task)) return null;
  const patch = settleOccurrence(task, { date: due, status: 'skipped', completedAt: now }, today);
  return patch.dueDate && patch.dueDate >= today ? { ...patch, dueDate: patch.dueDate } : null;
}
