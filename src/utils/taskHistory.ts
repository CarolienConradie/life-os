import type { ISODateString, Task, TaskLogEntry } from '@/types';

import { addDays, toISODate } from './date';
import { isRecurring } from './recurrence';

/** One dated history record: a task plus the log entry for that day. */
export interface HistoryEntry {
  task: Task;
  log: TaskLogEntry;
}

/**
 * Map of local date → history entries.
 *
 * Recurring tasks contribute one entry per logged occurrence. One-time tasks
 * contribute a synthetic `completed` entry on the day they were finished —
 * without this, completing a one-time task never appeared in history, which
 * made the calendar quietly misleading (it looked like only recurring work
 * counted).
 *
 * A late completion files under the day the task was *for*, not the day you got
 * to it: ticking off Monday's task on Tuesday belongs to Monday's row, the same
 * way `tasksStore.toggle` already logs a recurring occurrence at its due date.
 * Bucketing by the tap moment made every catch-up look like same-day work and
 * left the overdue day looking empty. Early completions keep the completion
 * date — filing them forward would put history entries in the future.
 */
export function buildLogByDate(tasks: Task[]): Map<ISODateString, HistoryEntry[]> {
  const map = new Map<ISODateString, HistoryEntry[]>();
  const add = (date: ISODateString, task: Task, log: TaskLogEntry) => {
    const list = map.get(date) ?? [];
    list.push({ task, log });
    map.set(date, list);
  };
  for (const task of tasks) {
    if (task.completionLog) {
      for (const log of task.completionLog) add(log.date, task, log);
    }
    if (!isRecurring(task.recurrence) && task.completed && task.completedAt) {
      const completedOn = toISODate(new Date(task.completedAt));
      const due = task.dueDate;
      const date = due && due < completedOn ? due : completedOn;
      add(date, task, { date, status: 'completed', completedAt: task.completedAt });
    }
  }
  return map;
}

export interface MonthStats {
  completed: number;
  skipped: number;
  missed: number;
}

/**
 * Totals by status for a given calendar month (0-indexed, JS convention).
 *
 * Up to `until` when given: a skip decided today for next week is recorded on
 * next week's day, and counting it now said the month held a skip it hasn't.
 */
export function monthCompletionStats(
  logByDate: Map<ISODateString, HistoryEntry[]>,
  year: number,
  month: number,
  until?: ISODateString,
): MonthStats {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  let completed = 0;
  let skipped = 0;
  let missed = 0;
  for (const [date, logs] of logByDate) {
    if (!date.startsWith(prefix)) continue;
    if (until && date > until) continue;
    for (const { log } of logs) {
      if (log.status === 'completed') completed += 1;
      else if (log.status === 'skipped') skipped += 1;
      else missed += 1;
    }
  }
  return { completed, skipped, missed };
}

/** How far back the streak's second number looks, in days ending today. */
export const STREAK_WINDOW = 30;

export interface TaskStreak {
  /** Days with something done, in a row: a day that let something pass ends it. */
  days: number;
  /** Of the last `STREAK_WINDOW` days that asked for something, how many had
   *  something done — "18 of 21". */
  kept: number;
  asked: number;
}

/**
 * The days something due was let pass: a repeat's day that went by unlogged
 * (the roll-forward's "passed", or one still owed), and a one-off's due day
 * gone by with it still open. Today is still in progress, so never one. A plan
 * isn't a deadline, and a skip was a decision: neither lets anything pass.
 */
export function lapsedDays(
  tasks: Task[],
  logByDate: Map<ISODateString, HistoryEntry[]>,
  today: ISODateString,
): Set<ISODateString> {
  const lapsed = new Set<ISODateString>();
  for (const [date, entries] of logByDate) {
    if (date < today && entries.some((e) => e.log.status === 'missed')) lapsed.add(date);
  }
  for (const task of tasks) {
    if (!task.dueDate || task.dueDate >= today) continue;
    const owed = isRecurring(task.recurrence)
      ? !task.completionLog?.some((e) => e.date === task.dueDate)
      : !task.completed;
    if (owed) lapsed.add(task.dueDate);
  }
  return lapsed;
}

/**
 * The flame, fairly. A day with something done adds to it; a day something due
 * was let pass with nothing done ends it; any other day — nothing due, or only
 * skips — neither adds nor breaks. It used to break on any day without a tick,
 * so a quiet Sunday ended it, and so did a skip, which the skip sheet promises
 * isn't held against you. Today, still in progress, only ever adds.
 *
 * The second number keeps one bad day from being the whole picture.
 */
export function taskStreak(
  tasks: Task[],
  logByDate: Map<ISODateString, HistoryEntry[]>,
  today: ISODateString,
): TaskStreak {
  const lapsed = lapsedDays(tasks, logByDate, today);
  const done = (d: ISODateString) =>
    logByDate.get(d)?.some((e) => e.log.status === 'completed') ?? false;

  let days = 0;
  let cursor = today;
  for (let i = 0; i < 366; i += 1) {
    if (done(cursor)) days += 1;
    else if (lapsed.has(cursor)) break;
    cursor = addDays(cursor, -1);
  }

  let kept = 0;
  let asked = 0;
  for (let i = 0; i < STREAK_WINDOW; i += 1) {
    const d = addDays(today, -i);
    if (done(d)) {
      kept += 1;
      asked += 1;
    } else if (lapsed.has(d)) asked += 1;
  }
  return { days, kept, asked };
}
