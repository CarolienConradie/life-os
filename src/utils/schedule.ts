import type { ISODateString, RecurrenceRule, Task, TaskRecurrence } from '@/types';

import { addDays, daysBetween } from './date.ts';

/**
 * The calendar's day-matching, in one place, for habits and tasks alike: every
 * N days from an anchor, a day of the month clamped to a shorter month, the nth
 * or last weekday. Habits keep their own pauses, schedule history and span
 * targets around it; tasks build their repeat rules on it.
 *
 * Tasks had presets walked forward from the current due date — no every-3-days,
 * no 2nd Tuesday, and moving a weekly task's date moved its weekday for good —
 * while the habits engine beside them already knew all of this.
 */

const dayOf = (date: ISODateString) => new Date(`${date}T00:00:00`);
const lastDayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();

/** On `anchor`, and every `n`th day after it. */
export function isEveryNthDay(anchor: ISODateString, date: ISODateString, n: number): boolean {
  const diff = daysBetween(anchor, date);
  return diff >= 0 && diff % Math.max(1, n) === 0;
}

/** Day `monthDay` of its month, clamped to a shorter month's last day — the
 *  31st is the 30th in April, not skipped. `-1` is the last day. */
export function isMonthDay(date: ISODateString, monthDay: number): boolean {
  const d = dayOf(date);
  const last = lastDayOf(d);
  return d.getDate() === (monthDay < 0 ? last : Math.min(monthDay, last));
}

/** The `nth` (1–4) `weekday` of its month — "2nd Tuesday" — or, for `-1`, the
 *  last one. */
export function isNthWeekday(date: ISODateString, nth: number, weekday: number): boolean {
  const d = dayOf(date);
  if (d.getDay() !== weekday) return false;
  if (nth > 0) return Math.ceil(d.getDate() / 7) === nth;
  return d.getDate() + 7 > lastDayOf(d);
}

/** Monday of the week `date` is in: weeks for "every N weeks" are counted
 *  between Mondays. */
function mondayOf(date: ISODateString): ISODateString {
  return addDays(date, -((dayOf(date).getDay() + 6) % 7));
}

/** The rule's whole step, never below 1. */
const stepOf = (rule: RecurrenceRule) => Math.max(1, Math.floor(rule.every || 1));

/**
 * Whether the rule lands on `date`. Anchored to the rule's own start, not a
 * task's current due date, so the grid stays where it was set.
 */
export function ruleMatches(rule: RecurrenceRule, date: ISODateString): boolean {
  if (date < rule.start) return false;
  if (rule.until && date > rule.until) return false;
  const every = stepOf(rule);
  const s = dayOf(rule.start);
  const d = dayOf(date);
  switch (rule.freq) {
    case 'day':
      return isEveryNthDay(rule.start, date, every);
    case 'week': {
      const days = rule.weekdays && rule.weekdays.length > 0 ? rule.weekdays : [s.getDay()];
      if (!days.includes(d.getDay())) return false;
      return (daysBetween(mondayOf(rule.start), mondayOf(date)) / 7) % every === 0;
    }
    case 'month': {
      const months = (d.getFullYear() - s.getFullYear()) * 12 + d.getMonth() - s.getMonth();
      return months % every === 0 && onItsDayOfMonth(rule, date);
    }
    case 'year':
      return (
        d.getMonth() === s.getMonth() &&
        (d.getFullYear() - s.getFullYear()) % every === 0 &&
        onItsDayOfMonth(rule, date)
      );
    default:
      return false;
  }
}

function onItsDayOfMonth(rule: RecurrenceRule, date: ISODateString): boolean {
  if (rule.nth !== undefined && rule.weekday !== undefined) {
    return isNthWeekday(date, rule.nth, rule.weekday);
  }
  return isMonthDay(date, rule.monthDay ?? dayOf(rule.start).getDate());
}

/** How far ahead one step of a rule can be, in days — the search's bound. */
function horizonOf(rule: RecurrenceRule): number {
  const every = stepOf(rule);
  switch (rule.freq) {
    case 'day':
      return every;
    case 'week':
      return 7 * every + 7;
    case 'month':
      return 31 * every + 62;
    default:
      return 366 * every + 366;
  }
}

/** The first day after `from` the rule lands on, or null when there is none —
 *  the rule's end has passed. */
export function nextRuleDate(rule: RecurrenceRule, from: ISODateString): ISODateString | null {
  const bound = horizonOf(rule);
  // A rule that starts later begins there, however far off.
  let cursor = from < rule.start ? addDays(rule.start, -1) : from;
  for (let i = 0; i < bound; i += 1) {
    cursor = addDays(cursor, 1);
    if (rule.until && cursor > rule.until) return null;
    if (ruleMatches(rule, cursor)) return cursor;
  }
  return null;
}

/**
 * A task's repeat as a rule: its own, or — for a task from before rules
 * (migration 0067) — its preset read as one, from its current due date as the
 * presets always were. Undefined for a one-off, an undated repeat, and chosen
 * days with none chosen.
 */
export function ruleOf(
  task: Pick<
    Task,
    'recurrence' | 'recurrenceRule' | 'dueDate' | 'recurrenceDays' | 'recurrenceAnchorDay'
  >,
): RecurrenceRule | undefined {
  if (task.recurrence === 'none') return undefined;
  if (task.recurrenceRule) return task.recurrenceRule;
  const start = task.dueDate;
  if (!start) return undefined;
  const monthDay = task.recurrenceAnchorDay;
  switch (task.recurrence) {
    case 'daily':
      return { freq: 'day', every: 1, start };
    case 'weekdays':
      return { freq: 'week', every: 1, weekdays: [1, 2, 3, 4, 5], start };
    case 'weekly':
      return { freq: 'week', every: 1, start };
    case 'biweekly':
      return { freq: 'week', every: 2, start };
    case 'custom':
      return task.recurrenceDays && task.recurrenceDays.length > 0
        ? { freq: 'week', every: 1, weekdays: task.recurrenceDays, start }
        : undefined;
    case 'monthly':
      return { freq: 'month', every: 1, ...(monthDay && { monthDay }), start };
    case 'quarterly':
      return { freq: 'month', every: 3, ...(monthDay && { monthDay }), start };
    case 'yearly':
      return { freq: 'year', every: 1, ...(monthDay && { monthDay }), start };
    default:
      return undefined;
  }
}

/**
 * The occurrence after `from`, for a task's repeat. `doneOn` — the day it was
 * done — is where an "every!" repeat counts its next one from. `logged` is how
 * many occurrences are already logged, for a repeat that ends after N times.
 *
 * Returns `from` itself for a repeat that can't advance (chosen days with none
 * chosen), as the presets did, and null once the repeat has ended.
 */
export function nextDueDate(
  task: Task,
  from: ISODateString,
  opts: { doneOn?: ISODateString; logged?: number } = {},
): ISODateString | null {
  const rule = ruleOf(task);
  if (!rule) return from;
  const logged = opts.logged ?? task.completionLog?.length ?? 0;
  if (rule.count && logged >= rule.count) return null;
  if (rule.fromDone) {
    // Counted from the day it was done, on that day's weekday or day of the
    // month: "every! 2 weeks" done on a Thursday is next due two Thursdays on.
    const base = opts.doneOn ?? from;
    const { weekdays: _w, nth: _n, weekday: _d, monthDay: _m, ...plain } = rule;
    return nextRuleDate({ ...plain, start: base }, base);
  }
  return nextRuleDate(rule, from);
}

/**
 * The preset nearest a rule, written beside it (0067) so a client from before
 * rules still reads something sensible: every 3 days reads as daily there, the
 * 2nd Tuesday as monthly. The last day of the month anchors to the 31st, which
 * the presets clamp to the last day.
 */
export function presetFor(rule: RecurrenceRule): {
  recurrence: TaskRecurrence;
  recurrenceDays?: number[];
  recurrenceAnchorDay?: number;
} {
  const every = stepOf(rule);
  const startDay = dayOf(rule.start);
  const anchor =
    rule.nth !== undefined
      ? undefined
      : (rule.monthDay ?? startDay.getDate()) < 0
        ? 31
        : (rule.monthDay ?? startDay.getDate());
  switch (rule.freq) {
    case 'day':
      return { recurrence: every <= 3 ? 'daily' : 'weekly' };
    case 'week': {
      const days = rule.weekdays?.length ? [...rule.weekdays].sort() : [startDay.getDay()];
      if (rule.fromDone || days.length === 1) {
        return { recurrence: every === 2 ? 'biweekly' : 'weekly' };
      }
      if (days.join() === '1,2,3,4,5') return { recurrence: 'weekdays' };
      return { recurrence: 'custom', recurrenceDays: days };
    }
    case 'month':
      return {
        recurrence: every === 3 ? 'quarterly' : 'monthly',
        ...(anchor !== undefined && { recurrenceAnchorDay: anchor }),
      };
    default:
      return {
        recurrence: 'yearly',
        ...(anchor !== undefined && { recurrenceAnchorDay: anchor }),
      };
  }
}

/** The rule's first occurrence: its start when it lands there, else the next
 *  day it does. */
export function firstRuleDate(rule: RecurrenceRule): ISODateString | null {
  return ruleMatches(rule, rule.start) ? rule.start : nextRuleDate(rule, rule.start);
}

/** Daily, or every weekday: a repeat Upcoming shows once rather than on each
 *  of its days. */
export function repeatsEveryDay(task: Task): boolean {
  const rule = ruleOf(task);
  if (!rule || rule.fromDone || stepOf(rule) !== 1) return false;
  if (rule.freq === 'day') return true;
  return rule.freq === 'week' && [...(rule.weekdays ?? [])].sort().join() === '1,2,3,4,5';
}
