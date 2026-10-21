import type { RecurrenceRule, Task, TaskCategory, TaskPriority, TaskRecurrence } from '@/types';

/**
 * Task taxonomy — categories, priorities and recurrence presented to the user.
 * Colour + icon live here so every task surface (rows, composer, filters)
 * stays visually consistent.
 */

export interface CategoryMeta {
  id: TaskCategory;
  label: string;
  icon: string; // Ionicons name
  color: string;
}

export const TASK_CATEGORIES: CategoryMeta[] = [
  { id: 'work', label: 'Work', icon: 'briefcase-outline', color: '#6B86A8' },
  { id: 'health', label: 'Health', icon: 'heart-outline', color: '#7E9B8A' },
  { id: 'personal', label: 'Personal', icon: 'person-outline', color: '#B5836A' },
  { id: 'learning', label: 'Learning', icon: 'book-outline', color: '#C29A3B' },
  { id: 'social', label: 'Social', icon: 'people-outline', color: '#8A7CA8' },
  { id: 'finance', label: 'Finance', icon: 'wallet-outline', color: '#5E7A6A' },
  { id: 'home', label: 'Home', icon: 'home-outline', color: '#9B8A6B' },
  { id: 'errands', label: 'Errands', icon: 'car-outline', color: '#7A8A9B' },
];

export const CATEGORY_BY_ID: Record<TaskCategory, CategoryMeta> = TASK_CATEGORIES.reduce(
  (acc, c) => {
    acc[c.id] = c;
    return acc;
  },
  {} as Record<TaskCategory, CategoryMeta>,
);

export interface PriorityMeta {
  id: TaskPriority;
  label: string;
  /** Sort weight — lower sorts first (higher urgency). */
  weight: number;
  tone: 'danger' | 'warning' | 'accent' | 'textFaint';
}

export const TASK_PRIORITIES: PriorityMeta[] = [
  { id: 'none', label: 'None', weight: 3, tone: 'textFaint' },
  { id: 'low', label: 'Low', weight: 2, tone: 'accent' },
  { id: 'medium', label: 'Medium', weight: 1, tone: 'warning' },
  { id: 'high', label: 'High', weight: 0, tone: 'danger' },
];

export const PRIORITY_BY_ID: Record<TaskPriority, PriorityMeta> = TASK_PRIORITIES.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<TaskPriority, PriorityMeta>,
);

export interface RecurrenceMeta {
  id: TaskRecurrence;
  label: string;
  icon: string;
}

export const RECURRENCE_OPTIONS: RecurrenceMeta[] = [
  { id: 'none', label: 'Once', icon: 'remove-circle-outline' },
  { id: 'daily', label: 'Daily', icon: 'sunny-outline' },
  { id: 'weekdays', label: 'Weekdays', icon: 'briefcase-outline' },
  { id: 'weekly', label: 'Weekly', icon: 'calendar-outline' },
  { id: 'biweekly', label: 'Every 2 weeks', icon: 'calendar-outline' },
  { id: 'monthly', label: 'Monthly', icon: 'calendar-number-outline' },
  { id: 'quarterly', label: 'Quarterly', icon: 'calendar-number-outline' },
  { id: 'yearly', label: 'Yearly', icon: 'gift-outline' },
];

export const RECURRENCE_BY_ID: Record<TaskRecurrence, RecurrenceMeta> = RECURRENCE_OPTIONS.reduce(
  (acc, r) => {
    acc[r.id] = r;
    return acc;
  },
  {} as Record<TaskRecurrence, RecurrenceMeta>,
);

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * How a task repeats, in words: "Weekly", "Every 2 weeks", and for chosen days
 * the days themselves — "Mon, Wed, Fri", week starting Monday. "Custom" said
 * nothing about when.
 */
export function recurrenceLabel(recurrence: TaskRecurrence, days?: number[]): string {
  if (recurrence !== 'custom') return RECURRENCE_BY_ID[recurrence]?.label ?? 'Repeats';
  const picked = [...(days ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return picked.length > 0 ? picked.map((d) => WEEKDAY_SHORT[d]).join(', ') : 'Custom days';
}

export type TaskSortKey = 'due' | 'priority' | 'created' | 'manual';

export const SORT_OPTIONS: { id: TaskSortKey; label: string }[] = [
  { id: 'due', label: 'Due date' },
  { id: 'priority', label: 'Priority' },
  { id: 'created', label: 'Recently added' },
  // Drag-to-reorder is only offered here: in any other mode the comparator
  // would immediately re-sort the list out from under the drag.
  { id: 'manual', label: 'Custom order' },
];

const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const UNIT: Record<RecurrenceRule['freq'], [string, string]> = {
  day: ['day', 'days'],
  week: ['week', 'weeks'],
  month: ['month', 'months'],
  year: ['year', 'years'],
};

/** "1st", "2nd", "3rd", "4th", "22nd". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** "the 2nd Tuesday", "the last Friday". */
export function nthWeekdayWords(nth: number, weekday: number): string {
  return `the ${nth < 0 ? 'last' : ordinal(nth)} ${WEEKDAY_LONG[weekday]}`;
}

/** Monday-first weekday names: "Mon, Wed, Fri". */
const weekdayList = (days: number[]) =>
  [...days]
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map((d) => WEEKDAY_SHORT[d])
    .join(', ');

/**
 * A rule in words (migration 0067): "Every 3 days", "Every 2 weeks on Tue",
 * "Monthly on the 2nd Tuesday", "Monthly on the last day", "Yearly on 14
 * October", "2 weeks after it's done" — and its end, "· until Dec 1" or
 * "· 10 times".
 */
export function ruleLabel(rule: RecurrenceRule): string {
  const every = Math.max(1, rule.every);
  const [one, many] = UNIT[rule.freq];
  const start = new Date(`${rule.start}T00:00:00`);
  let words: string;
  if (rule.fromDone) {
    words = `${every === 1 ? `A ${one}` : `${every} ${many}`} after it’s done`;
  } else if (rule.freq === 'day') {
    words = every === 1 ? 'Daily' : `Every ${every} days`;
  } else if (rule.freq === 'week') {
    const days = rule.weekdays?.length ? rule.weekdays : [start.getDay()];
    const weekdays = days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d));
    if (every === 1 && weekdays) words = 'Weekdays';
    else words = `${every === 1 ? 'Weekly' : `Every ${every} weeks`} on ${weekdayList(days)}`;
  } else {
    const onDay =
      rule.nth !== undefined && rule.weekday !== undefined
        ? nthWeekdayWords(rule.nth, rule.weekday)
        : (rule.monthDay ?? start.getDate()) < 0
          ? 'the last day'
          : `the ${ordinal(rule.monthDay ?? start.getDate())}`;
    if (rule.freq === 'month') {
      words = `${every === 1 ? 'Monthly' : `Every ${every} months`} on ${onDay}`;
    } else {
      const month = MONTH_LONG[start.getMonth()];
      const when =
        rule.nth !== undefined || (rule.monthDay ?? 0) < 0
          ? `${onDay} of ${month}`
          : `${rule.monthDay ?? start.getDate()} ${month}`;
      words = `${every === 1 ? 'Yearly' : `Every ${every} years`} on ${when}`;
    }
  }
  if (rule.until) {
    const d = new Date(`${rule.until}T00:00:00`);
    words += ` · until ${d.getDate()} ${MONTH_LONG[d.getMonth()]!.slice(0, 3)}`;
  } else if (rule.count) words += ` · ${rule.count} times`;
  return words;
}

/** How a task repeats, in words — its rule when it has one, else its preset. */
export function repeatLabel(
  task: Pick<Task, 'recurrence' | 'recurrenceDays' | 'recurrenceRule'>,
): string {
  return task.recurrenceRule
    ? ruleLabel(task.recurrenceRule)
    : recurrenceLabel(task.recurrence, task.recurrenceDays);
}
