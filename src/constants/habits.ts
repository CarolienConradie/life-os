import type { HabitCadence, HabitCategory } from '@/types';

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
 * How often a habit is due, in words — 'Daily', 'Weekly', 'Mon, Wed, Fri'.
 *
 * Rows used to fall back to a hardcoded "Daily habit" whenever there was no
 * streak to show, which quietly mislabelled every habit that isn't daily: a
 * Monday/Wednesday/Friday gym session read as a daily one you had missed.
 */
export function cadenceLabel(habit: {
  cadence: HabitCadence;
  scheduleDays?: number[];
  intervalDays?: number;
}): string {
  switch (habit.cadence) {
    case 'weekly':
      return 'Weekly';
    case 'monthly':
      return 'Monthly';
    case 'nthWeekday':
      return 'Monthly';
    case 'interval': {
      const n = habit.intervalDays ?? 2;
      return n === 1 ? 'Daily' : `Every ${n} days`;
    }
    case 'specificDays': {
      const days = habit.scheduleDays ?? [];
      if (days.length === 0) return 'On chosen days';
      if (days.length === 7) return 'Daily';
      return WEEKDAYS.filter((d) => days.includes(d.value))
        .map((d) => d.label)
        .join(', ');
    }
    default:
      return 'Daily habit';
  }
}
