import type { ISODateString, Routine, Task } from '@/types';
import { addDays, buildLogByDate, isRecurring, logForDate } from '@/utils';
import { type DayLoad, dayLoad } from '@/utils/dayLoad';

/**
 * The weekly review's questions, as data: what's overdue, what the coming week
 * holds against its free time, what's waiting undated or parked, and what got
 * done. Pure, so the screen only asks.
 */

/** Open and overdue, oldest first: one-offs past their due day, and repeats
 *  still owing a day gone by. Parked tasks aren't due. */
export function overdueForReview(tasks: Task[], today: ISODateString): Task[] {
  return tasks
    .filter((t) => {
      if (t.completed || t.someday || !t.dueDate || t.dueDate >= today) return false;
      return isRecurring(t.recurrence) ? !logForDate(t, t.dueDate) : true;
    })
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
}

/** Waiting with no day — undated, and unplanned or planned for a day gone by —
 *  and parked, newest first. One-offs only: a repeat is on its own days. */
export function sweepForReview(
  tasks: Task[],
  today: ISODateString,
): { anytime: Task[]; someday: Task[] } {
  const open = tasks
    .filter((t) => !t.completed && !isRecurring(t.recurrence))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    anytime: open.filter((t) => !t.someday && !t.dueDate && (!t.plannedOn || t.plannedOn < today)),
    someday: open.filter((t) => t.someday),
  };
}

/** The seven days from `start`, each with its load. */
export function weekAhead(
  tasks: Task[],
  routines: Routine[],
  start: ISODateString,
  window: { start: number; end: number },
  today: ISODateString,
  nowMinutes: number,
): DayLoad[] {
  return Array.from({ length: 7 }, (_, i) =>
    dayLoad(tasks, routines, addDays(start, i), window, today, nowMinutes),
  );
}

export interface DoneItem {
  id: string;
  title: string;
  date: ISODateString;
}

/** What got done in the seven days to today, newest first — each done day of a
 *  repeat, and each one-off, on the day it counts for. */
export function doneThisWeek(tasks: Task[], today: ISODateString): DoneItem[] {
  const from = addDays(today, -6);
  const items: DoneItem[] = [];
  for (const [date, entries] of buildLogByDate(tasks)) {
    if (date < from || date > today) continue;
    for (const { task, log } of entries) {
      if (log.status === 'completed') items.push({ id: task.id, title: task.title, date });
    }
  }
  return items.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

/** The first day of the week `date` is in, for a week starting on `weekStartDay`. */
export function weekStartOf(date: ISODateString, weekStartDay: number): ISODateString {
  const day = new Date(`${date}T00:00:00`).getDay();
  return addDays(date, -((day - weekStartDay + 7) % 7));
}

/**
 * Whether Today offers the review: on the day the week starts, unless it was
 * reviewed this week already or put off until later.
 */
export function reviewDueOn(
  today: ISODateString,
  weekStartDay: number,
  lastReviewed: ISODateString | undefined,
  putOffUntil: ISODateString | undefined,
): boolean {
  if (weekStartOf(today, weekStartDay) !== today) return false;
  if (lastReviewed && lastReviewed >= weekStartOf(today, weekStartDay)) return false;
  return !(putOffUntil && putOffUntil >= today);
}
