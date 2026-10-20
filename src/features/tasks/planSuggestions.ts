import type { ISODateString, Task } from '@/types';
import { addDays, isRecurring } from '@/utils';

/** How far ahead "due soon" looks, in days after today. */
export const DUE_SOON_DAYS = 3;
/** The most recent undated tasks offered, and parked ones. */
const ANYTIME_SHOWN = 8;
const SOMEDAY_SHOWN = 5;

export interface PlanSuggestions {
  /** Already on today's plan — there to take off. */
  planned: Task[];
  /** Planned for an earlier day and not done: not overdue, just undecided. */
  fromBefore: Task[];
  /** Due in the next few days, and not yet planned. */
  dueSoon: Task[];
  /** Undated and unplanned, newest first. */
  anytime: Task[];
  /** Parked, newest first. */
  someday: Task[];
}

/**
 * Whether "Plan for today" means anything for a task: a one-off not done, and
 * not already due by today — that's on today's list already — unless it's on
 * today's plan, to take off.
 */
export function offersPlanToday(task: Task, today: ISODateString): boolean {
  if (task.completed || isRecurring(task.recurrence)) return false;
  return task.plannedOn === today || !(task.dueDate && task.dueDate <= today);
}

const newestFirst = (a: Task, b: Task) => (a.createdAt < b.createdAt ? 1 : -1);

/**
 * What planning today could take from (migration 0065): what was planned
 * before and not done, what's due soon, what was captured with no date, and
 * what's parked. Already-due work isn't offered — it's on today's list.
 *
 * One-offs only: a repeat is on its own days. A plan from yesterday that
 * wasn't done lands here rather than going red — it was never a deadline.
 */
export function planSuggestions(tasks: Task[], today: ISODateString): PlanSuggestions {
  const open = tasks.filter((t) => !t.completed && !isRecurring(t.recurrence));
  const dueBy = addDays(today, DUE_SOON_DAYS);
  const plannedToday = (t: Task) => t.plannedOn === today;
  const onTodayByDue = (t: Task) => !!t.dueDate && t.dueDate <= today;
  const planned = open.filter(plannedToday);
  const fromBefore = open.filter((t) => !!t.plannedOn && t.plannedOn < today && !onTodayByDue(t));
  const seen = new Set([...planned, ...fromBefore].map((t) => t.id));
  const dueSoon = open
    .filter((t) => !seen.has(t.id) && !!t.dueDate && t.dueDate > today && t.dueDate <= dueBy)
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
  const anytime = open
    .filter((t) => !seen.has(t.id) && !t.dueDate && !t.someday && !t.plannedOn)
    .sort(newestFirst)
    .slice(0, ANYTIME_SHOWN);
  const someday = open
    .filter((t) => t.someday)
    .sort(newestFirst)
    .slice(0, SOMEDAY_SHOWN);
  return { planned, fromBefore, dueSoon, anytime, someday };
}
