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

/**
 * Consecutive days ending today with at least one completion. Today not yet
 * having a completion doesn't break the streak (the day is still in progress) —
 * counting resumes from yesterday, matching how habit streaks behave.
 */
export function completionStreak(
  logByDate: Map<ISODateString, HistoryEntry[]>,
  today: ISODateString,
): number {
  const didComplete = (d: ISODateString) =>
    logByDate.get(d)?.some((e) => e.log.status === 'completed') ?? false;
  let cursor = didComplete(today) ? today : addDays(today, -1);
  let count = 0;
  while (count < 366 && didComplete(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}
