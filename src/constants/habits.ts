import type { HabitCadence, HabitCategory } from '@/types';
import { isSpanCadence } from '@/utils/streak';

/**
 * Habit taxonomy and reminder presets. Colour + icon per category keep habit
 * surfaces (cards, composer, detail, dashboard) visually consistent.
 */

export interface HabitCategoryMeta {
  id: HabitCategory;
  label: string;
  icon: string; // Ionicons name
  color: string;
}

export const HABIT_CATEGORIES: HabitCategoryMeta[] = [
  { id: 'health', label: 'Health', icon: 'heart-outline', color: '#7E9B8A' },
  { id: 'focus', label: 'Focus', icon: 'eye-outline', color: '#6B86A8' },
  { id: 'learning', label: 'Learning', icon: 'book-outline', color: '#C29A3B' },
  { id: 'movement', label: 'Movement', icon: 'walk-outline', color: '#B5836A' },
  { id: 'wellness', label: 'Wellness', icon: 'leaf-outline', color: '#8A7CA8' },
  { id: 'creativity', label: 'Creativity', icon: 'color-palette-outline', color: '#9B6B8A' },
  { id: 'social', label: 'Social', icon: 'people-outline', color: '#6A8AB5' },
];

export const HABIT_CATEGORY_BY_ID: Record<HabitCategory, HabitCategoryMeta> =
  HABIT_CATEGORIES.reduce(
    (acc, c) => {
      acc[c.id] = c;
      return acc;
    },
    {} as Record<HabitCategory, HabitCategoryMeta>,
  );

/** Common reminder times offered as presets (24h 'HH:mm'). Day-part tokens
 *  ("morning"/"afternoon"/"evening") schedule the habit loosely without a
 *  notification — they place it in the day's agenda, not on the clock. */
export const REMINDER_TIMES: { value: string; label: string }[] = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: '06:30', label: '6:30' },
  { value: '07:00', label: '7:00' },
  { value: '08:00', label: '8:00' },
  { value: '12:00', label: '12:00' },
  { value: '18:00', label: '18:00' },
  { value: '20:00', label: '20:00' },
  { value: '21:00', label: '21:00' },
];

/**
 * Unit options for a multi-count habit (target > 1). `undefined` value = plain
 * "times". Purely a display label; progress is still counted in whole taps.
 */
export const HABIT_UNITS: { value: string | undefined; label: string }[] = [
  { value: undefined, label: 'times' },
  { value: 'min', label: 'min' },
  { value: 'glasses', label: 'glasses' },
  { value: 'cups', label: 'cups' },
  { value: 'pages', label: 'pages' },
  { value: 'reps', label: 'reps' },
  { value: 'sets', label: 'sets' },
  { value: 'km', label: 'km' },
  { value: 'steps', label: 'steps' },
];

/** JS weekday numbers (0=Sun..6=Sat) ordered Monday-first for the picker. */
export const WEEKDAYS: { value: number; label: string }[] = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

export function formatReminderTime(time?: string): string {
  if (!time) return '';
  if (time === 'morning' || time === 'afternoon' || time === 'evening') {
    return time.charAt(0).toUpperCase() + time.slice(1);
  }
  const [h, m] = time.split(':');
  const hour = Number.parseInt(h ?? '0', 10);
  const minute = m ?? '00';
  const period = hour >= 12 ? 'PM' : 'AM';
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:${minute} ${period}`;
}

/**
 * How often a habit is due, in words — "Every day", "Mon, Wed, Fri",
 * "3 walks a week", "The last Sunday of the month".
 *
 * Rows used to fall back to a hardcoded "Daily habit" whenever there was no
 * streak to show, and the detail screen printed "Weekly" or "Daily" and nothing
 * else — so a Monday/Wednesday/Friday gym session read as a daily one you had
 * missed, and its reminder as one that fired every day. Every surface that
 * names a schedule reads this.
 *
 * A weekly habit's target is part of its schedule ("3× a week"); for every
 * other cadence the target is how many times on a due day, which
 * `timesLabel` says separately.
 */
export function cadenceLabel(habit: {
  cadence: HabitCadence;
  scheduleDays?: number[];
  intervalDays?: number;
  targetPerPeriod?: number;
  unit?: string;
  monthDay?: number;
  nthWeek?: number;
  nthWeekday?: number;
}): string {
  switch (habit.cadence) {
    case 'weekly': {
      const target = Math.max(1, habit.targetPerPeriod ?? 1);
      if (habit.unit) return `${target} ${habit.unit} a week`;
      return target === 1 ? 'Once a week' : `${target}× a week`;
    }
    case 'perMonth': {
      const target = Math.max(1, habit.targetPerPeriod ?? 1);
      if (habit.unit) return `${target} ${habit.unit} a month`;
      return target === 1 ? 'Once a month' : `${target}× a month`;
    }
    case 'perDays': {
      // "in every", not "every": any day of each stretch will do, which is
      // what sets it apart from the interval cadence's one fixed day.
      const target = Math.max(1, habit.targetPerPeriod ?? 1);
      const n = habit.intervalDays ?? 7;
      if (habit.unit) return `${target} ${habit.unit} in every ${n} days`;
      return `${target === 1 ? 'Once' : `${target}×`} in every ${n} days`;
    }
    case 'monthly':
      return `Monthly, on the ${ordinal(habit.monthDay ?? 1)}`;
    case 'nthWeekday': {
      const weekday = WEEKDAY_NAMES[habit.nthWeekday ?? 1];
      const nth = habit.nthWeek ?? 1;
      return `The ${nth < 0 ? 'last' : ordinal(nth)} ${weekday} of the month`;
    }
    case 'interval': {
      const n = habit.intervalDays ?? 2;
      return n === 1 ? 'Every day' : `Every ${n} days`;
    }
    case 'specificDays': {
      const days = habit.scheduleDays ?? [];
      if (days.length === 0) return 'On chosen days';
      if (days.length === 7) return 'Every day';
      if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return 'Weekdays';
      if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Weekends';
      return WEEKDAYS.filter((d) => days.includes(d.value))
        .map((d) => d.label)
        .join(', ');
    }
    default:
      return 'Every day';
  }
}

/**
 * How many times a due day asks for, when it is more than once — "8 glasses a
 * day", "3× each time". Null for a once-a-day habit and for a span one (a
 * week, a month, N days), whose target is already in `cadenceLabel`.
 *
 * "Each time" rather than "a day" for the cadences that skip days: a monthly
 * habit with a target of 3 needs three on its one due day, which "3× per month"
 * — what the composer used to say — promised otherwise.
 */
export function timesLabel(habit: {
  cadence: HabitCadence;
  targetPerPeriod: number;
  unit?: string;
  measure?: { kind: 'amount' | 'minutes'; target: number; unit: string };
}): string | null {
  // A measured habit's target is an amount: "2,000 ml a day", "30 min each time".
  if (habit.measure) {
    const amount = `${habit.measure.target.toLocaleString()} ${habit.measure.unit}`;
    return `${amount} ${habit.cadence === 'daily' ? 'a day' : 'each time'}`;
  }
  const target = Math.max(1, habit.targetPerPeriod);
  if (isSpanCadence(habit.cadence) || target === 1) return null;
  const amount = habit.unit ? `${target} ${habit.unit}` : `${target}×`;
  return `${amount} ${habit.cadence === 'daily' ? 'a day' : 'each time'}`;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const suffix = { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th';
  return `${n}${suffix}`;
}
