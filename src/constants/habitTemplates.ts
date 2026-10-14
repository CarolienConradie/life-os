import type { HabitCadence, HabitCategory, HabitMeasure } from '@/types';

/**
 * Starting points in the composer: a habit with a schedule that suits it,
 * filled in for the person to change rather than created for them.
 *
 * Each one shows a different way a habit can be kept — an amount, minutes,
 * sessions in a week, fixed days, twice a month, a habit being broken — so the
 * list doubles as a quiet tour of what the composer can do. Nothing here is
 * advice about how often a person *should* do anything; `why` only says what
 * the schedule means.
 */
export interface HabitTemplate {
  id: string;
  name: string;
  icon: string;
  category: HabitCategory;
  kind?: 'build' | 'quit';
  allowance?: number;
  cadence: HabitCadence;
  targetPerPeriod: number;
  measure?: HabitMeasure;
  scheduleDays?: number[];
  /** A day part ("morning") or a clock time; absent for any time. */
  reminderTime?: string;
  /** What the schedule means, in a line. */
  why: string;
}

export const HABIT_TEMPLATES: HabitTemplate[] = [
  {
    id: 'water',
    name: 'Drink water',
    icon: 'water-outline',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    measure: { kind: 'amount', target: 2000, unit: 'ml' },
    why: '2,000 ml a day, logged a glass or a bottle at a time.',
  },
  {
    id: 'read',
    name: 'Read',
    icon: 'book-outline',
    category: 'learning',
    cadence: 'daily',
    targetPerPeriod: 1,
    measure: { kind: 'amount', target: 20, unit: 'pages' },
    reminderTime: 'evening',
    why: 'Twenty pages a day, in the evening.',
  },
  {
    id: 'meditate',
    name: 'Meditate',
    icon: 'flower-outline',
    category: 'wellness',
    cadence: 'daily',
    targetPerPeriod: 1,
    measure: { kind: 'minutes', target: 10, unit: 'min' },
    reminderTime: 'morning',
    why: 'Ten minutes each morning — start a timer, or log the minutes.',
  },
  {
    id: 'walk',
    name: 'Long walk',
    icon: 'walk-outline',
    category: 'movement',
    cadence: 'weekly',
    targetPerPeriod: 3,
    why: 'Three a week, on whichever days suit.',
  },
  {
    id: 'strength',
    name: 'Strength session',
    icon: 'barbell-outline',
    category: 'movement',
    cadence: 'specificDays',
    targetPerPeriod: 1,
    scheduleDays: [1, 3, 5],
    reminderTime: '17:30',
    why: 'Monday, Wednesday and Friday at half past five.',
  },
  {
    id: 'call',
    name: 'Call someone I love',
    icon: 'call-outline',
    category: 'social',
    cadence: 'perMonth',
    targetPerPeriod: 2,
    why: 'Twice a month, any day — with how many days are left.',
  },
  {
    id: 'phone',
    name: 'No phone in bed',
    icon: 'phone-portrait-outline',
    category: 'wellness',
    kind: 'quit',
    allowance: 0,
    cadence: 'daily',
    targetPerPeriod: 1,
    why: 'A habit to break: record a slip if it happens, and count the days between.',
  },
];
