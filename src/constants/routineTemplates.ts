import type { RoutineType } from '@/types';

/**
 * Starting points in the builder: a routine with steps that suit it, filled in
 * for the person to change rather than created for them.
 *
 * Each step has a real length, so the plan, the timed player and the done-by
 * maths work from the first run, and two or three are marked essential, so
 * essentials only has something to keep on a rough day. No times: when a
 * routine starts is the person's to say, in When?, and a time nobody picked
 * would be one the rough-day offer measured them against.
 */
export interface RoutineTemplateStep {
  title: string;
  durationMinutes: number;
  essential?: boolean;
}

export interface RoutineTemplate {
  id: string;
  name: string;
  icon: string;
  type: RoutineType;
  /** 0 = Sunday … 6 = Saturday; empty for every day. */
  days: number[];
  steps: RoutineTemplateStep[];
  /** What it is, in a line. */
  why: string;
}

const WEEKDAYS = [1, 2, 3, 4, 5];

export const ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    id: 'morningReset',
    name: 'Morning reset',
    icon: 'sunny-outline',
    type: 'morning',
    days: [],
    steps: [
      { title: 'Glass of water', durationMinutes: 2, essential: true },
      { title: 'Make the bed', durationMinutes: 3 },
      { title: 'Stretch', durationMinutes: 10 },
      { title: 'Shower and get ready', durationMinutes: 15, essential: true },
      { title: 'Breakfast', durationMinutes: 15 },
      { title: 'Look over today’s plan', durationMinutes: 5, essential: true },
    ],
    why: 'Fifty minutes every morning; water, getting ready and the plan are the essentials.',
  },
  {
    id: 'windDown',
    name: 'Wind-down',
    icon: 'moon-outline',
    type: 'evening',
    days: [],
    steps: [
      { title: 'Phone on charge, outside the bedroom', durationMinutes: 2, essential: true },
      { title: 'Tidy one surface', durationMinutes: 5 },
      { title: 'Write tomorrow’s three things', durationMinutes: 5, essential: true },
      { title: 'Teeth and skincare', durationMinutes: 5, essential: true },
      { title: 'Read', durationMinutes: 20 },
      { title: 'Lights out', durationMinutes: 1 },
    ],
    why: 'Under forty minutes every evening, ending with the lights out.',
  },
  {
    id: 'workdayStart',
    name: 'Workday start-up',
    icon: 'briefcase-outline',
    type: 'workday',
    days: WEEKDAYS,
    steps: [
      { title: 'Clear the desk', durationMinutes: 3 },
      { title: 'Read the day’s calendar', durationMinutes: 5, essential: true },
      { title: 'Inbox: sort, don’t answer', durationMinutes: 10 },
      { title: 'Choose the one thing that matters most', durationMinutes: 3, essential: true },
      { title: 'Close what you won’t need', durationMinutes: 2 },
    ],
    why: 'Twenty-three minutes on weekdays, before the first piece of real work.',
  },
  {
    id: 'workdayShutdown',
    name: 'Workday shut-down',
    icon: 'power-outline',
    type: 'workday',
    days: WEEKDAYS,
    steps: [
      { title: 'Write down loose ends', durationMinutes: 5, essential: true },
      { title: 'Inbox: anything that can’t wait', durationMinutes: 10 },
      { title: 'Pick tomorrow’s first task', durationMinutes: 3, essential: true },
      { title: 'Tidy the desk', durationMinutes: 5 },
      { title: 'Close the laptop', durationMinutes: 1, essential: true },
    ],
    why: 'Twenty-four minutes on weekdays, so the work stays at work.',
  },
  {
    id: 'weeklyReset',
    name: 'Weekly reset',
    icon: 'calendar-outline',
    type: 'weekend',
    days: [0],
    steps: [
      { title: 'Look back at the week', durationMinutes: 15, essential: true },
      { title: 'Plan the week ahead', durationMinutes: 20, essential: true },
      { title: 'Meal plan and shopping list', durationMinutes: 20 },
      { title: 'Put a load of laundry on', durationMinutes: 5 },
      { title: 'Reset the house', durationMinutes: 30 },
      { title: 'Clear the inbox and downloads', durationMinutes: 15 },
    ],
    why: 'About two hours on Sundays; looking back and planning ahead are the essentials.',
  },
];
