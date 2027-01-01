import { DEMO_USER_ID } from '@/constants/demo';
import type { DayEvent } from '@/store/eventsStore';
import type {
  AppDay,
  DailyStateCheckIn,
  DayContext,
  DayContextKind,
  Emotion,
  Habit,
  HabitAmount,
  HabitSkip,
  HabitSkipReason,
  HealthDay,
  ISODateString,
  MoodCheckIn,
  MorningEntry,
  Reflection,
  Routine,
  RoutineStart,
  RoutineStep,
  RoutineStepEvent,
  SkippableRitual,
  StateMeasure,
  StateSlot,
  Task,
  UserProfile,
} from '@/types';

import { toISODate } from './date';
import { createId } from './id';
const now = new Date().toISOString();

// Local days, like every date the app itself writes: a UTC slice put the demo's
// "today" on yesterday for anyone opening it just after local midnight.
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toISODate(d);
}

function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

const today = daysAgo(0);

/** The first day from today whose weekday (0 = Sunday) is one of `days`. */
function nextOn(days: number[]): string {
  for (let n = 0; n < 7; n += 1) {
    const d = new Date();
    d.setDate(d.getDate() + n);
    if (days.includes(d.getDay())) return toISODate(d);
  }
  return today;
}

/** Days of history the instrument surfaces get. Chosen to clear the widest
 *  evidence gate (`weekdayClaim`: 6 observations per weekday ≈ 6 weeks) with
 *  room for the gaps below. */
const HISTORY_DAYS = 90;

/**
 * Deterministic value noise: mulberry32 keyed by (stream, day).
 *
 * `Math.random()` would reseed the whole demo on every page load: the mood
 * curve would be a different shape each time, and no two screenshots of the
 * same screen would agree. Keying on the day index instead means day 42 always
 * gets the same jitter, while different `stream` values stay uncorrelated, so
 * mood and sleep aren't secretly the same series.
 *
 * Returns a float in [-1, 1].
 */
function noise(stream: number, day: number): number {
  let t = (day * 0x9e3779b9 + stream * 0x85ebca6b) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((((t ^ (t >>> 14)) >>> 0) % 2001) - 1000) / 1000;
}

function clamp10(n: number): number {
  return Math.max(1, Math.min(10, Math.round(n)));
}

/** JS weekday (0=Sun) for a day index counted backwards from today. */
function weekdayOf(dayIndex: number): number {
  const d = new Date();
  d.setDate(d.getDate() - dayIndex);
  return d.getDay();
}

function atTime(dayIndex: number, hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() - dayIndex);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

/**
 * Days with no self-report at all.
 *
 * A flat 100% coverage would be a lie about what adherence looks like, and it
 * would leave the coverage panel: the one thing the baseline dashboard asks
 * you to read *first*, with nothing to say. These line up with the day-context
 * markers below: the flu, the trip, the deadline crunch.
 */
const MISSED_RITUAL_DAYS = new Set([4, 17, 18, 19, 31, 46, 47, 55, 68, 69, 70, 83]);

/**
 * Days the app was never opened at all.
 *
 * The trip and the worst of the flu. This is the distinction `app_days`
 * (migration 0049) exists to record: a day with nothing in it that the person
 * was not there for is not evidence about their habits, and without this column
 * it is indistinguishable from a day they were here and did nothing.
 */
const UNOPENED_DAYS = new Set([18, 19, 69, 70]);

/** Missed days the person later recorded as having had nothing to log:
 *  silence converted into an answer. */
const CLOSED_DAYS = [17, 46, 55];

/** Days where the ritual was explicitly set aside rather than silently dropped:
 *  the distinction the missingness layer exists to record. */
const SKIPPED_MORNINGS = [4, 31, 68];
const SKIPPED_EVENINGS = [17, 46, 69];
/** The midday slot is the newest prompt and the easiest to let slide, so it is
 *  seeded thinner than the bookends: roughly two days in three. */
const SKIPPED_MIDDAYS = [1, 5, 8, 11, 14, 20, 23, 27, 33, 38, 44, 51, 57, 62, 66, 74, 79, 86];

// Profile

export const demoProfile: UserProfile = {
  id: DEMO_USER_ID,
  email: 'demo@lifeos.app',
  displayName: 'Alex',
  focusAreas: ['health', 'growth', 'creativity', 'relationships'],
  preferredRoutineTimes: ['morning', 'evening'],
  habitGoal: 4,
  wellnessPriorities: ['sleep', 'energy', 'mood', 'focus'],
  customAffirmations: [
    'I am building a life I love, one day at a time.',
    'Progress matters more than perfection.',
  ],
  favoriteAffirmations: [],
  customCategories: { task: [], habit: [], routine: [] },
  onboardingComplete: true,
  createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
  updatedAt: now,
};

// Tasks

const PAST_TASK_TITLES = [
  ['Send invoice', 'work'],
  ['Water the plants', 'home'],
  ['Physio exercises', 'health'],
  ['Reply to Sam', 'social'],
  ['Renew car licence', 'errands'],
  ['Draft team update', 'work'],
  ['Batch cook Sunday lunch', 'health'],
  ['Fix the bathroom light', 'home'],
  ['Book flights', 'errands'],
  ['Read two papers', 'learning'],
  ['Call the bank', 'errands'],
  ['Plan the weekend', 'personal'],
] as const;

/**
 * Three months of finished tasks.
 *
 * Not decoration: `taskLatency` on Analytics needs 15 completed dated tasks
 * before it will say anything, Task history is empty without them, and the
 * weekly review has nothing to review. A third of them are completed a day or
 * two after they were due, because that is what the latency measure is *for*:
 * a log where everything lands exactly on its due date measures nothing.
 */
const demoTaskHistory: Task[] = (() => {
  const tasks: Task[] = [];
  for (let i = 3; i < HISTORY_DAYS; i += 3) {
    const [title, category] = PAST_TASK_TITLES[(i / 3) % PAST_TASK_TITLES.length]!;
    // Most land on the day; some slip by a day or two.
    const slip = noise(50, i) > 0.4 ? 2 : noise(51, i) > 0.25 ? 1 : 0;
    const completedOn = Math.max(0, i - slip);
    tasks.push({
      id: createId('task'),
      userId: DEMO_USER_ID,
      title,
      category,
      priority: noise(52, i) > 0.5 ? 'high' : noise(53, i) > 0 ? 'medium' : 'low',
      recurrence: 'none',
      dueDate: daysAgo(i),
      completed: true,
      completedAt: atTime(completedOn, 16, 20),
      createdAt: atTime(i + 2, 8, 0),
      updatedAt: atTime(completedOn, 16, 20),
    });
  }
  return tasks;
})();

/** The last day of this month: the demo's rent is due then. */
const monthEnd = (() => {
  const d = new Date();
  return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
})();

export const demoTasks: Task[] = [
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Pay the rent',
    category: 'finance',
    priority: 'high',
    // A repeat only a rule can say (0067): the last day of every month.
    recurrence: 'monthly',
    recurrenceAnchorDay: 31,
    recurrenceRule: { freq: 'month', every: 1, monthDay: -1, start: monthEnd },
    dueDate: monthEnd,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Prepare weekly meal plan',
    category: 'health',
    priority: 'medium',
    recurrence: 'weekly',
    dueDate: today,
    // Next week's differs from the series: one occurrence edited, so Upcoming
    // and the Plan tab show an exception without splitting the series.
    overrides: {
      [daysFromNow(7)]: { title: 'Prepare meal plan for guests on Saturday', estimateMinutes: 45 },
    },
    // A repeat's steps, ticked for this week's: next week's start fresh.
    steps: [
      { id: createId('step'), title: 'Check what’s in the fridge', doneOn: today },
      { id: createId('step'), title: 'Pick five dinners' },
      { id: createId('step'), title: 'Write the shopping list' },
    ],
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Pack gym bag',
    category: 'health',
    priority: 'low',
    // A repeat on chosen weekdays, from the next of them.
    recurrence: 'custom',
    recurrenceDays: [1, 3, 5],
    dueDate: nextOn([1, 3, 5]),
    dueTime: 'evening',
    estimateMinutes: 5,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Draft Q4 goals',
    category: 'work',
    priority: 'medium',
    recurrence: 'none',
    dueDate: daysFromNow(3),
    tags: ['q4', 'planning'],
    estimateMinutes: 60,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Frame the holiday photos',
    category: 'home',
    priority: 'none',
    recurrence: 'none',
    // No date, planned for today (0065): on today's list without being due.
    plannedOn: today,
    tags: ['weekend'],
    estimateMinutes: 45,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Review project proposal',
    category: 'work',
    priority: 'high',
    recurrence: 'none',
    dueDate: today,
    // A timed, reminder-backed task so the demo shows what a scheduled task
    // looks like: every other seed task is date-only.
    dueTime: '09:00',
    reminderEnabled: true,
    // Two reminders (0068): at the time, and fifteen minutes before.
    reminders: [
      { kind: 'before', minutes: 15 },
      { kind: 'before', minutes: 0 },
    ],
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Call Mom',
    category: 'social',
    priority: 'medium',
    recurrence: 'none',
    dueDate: today,
    completed: true,
    completedAt: new Date(Date.now() - 3600000).toISOString(),
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Book dentist appointment',
    category: 'health',
    priority: 'low',
    recurrence: 'none',
    dueDate: daysFromNow(2),
    // Moved four times since it was first due (0066), so it's Slipping.
    moves: [
      { field: 'due', from: daysAgo(18), to: daysAgo(11), at: `${daysAgo(18)}T19:00:00.000Z` },
      { field: 'due', from: daysAgo(11), to: daysAgo(4), at: `${daysAgo(11)}T19:00:00.000Z` },
      { field: 'due', from: daysAgo(4), to: today, at: `${daysAgo(4)}T19:00:00.000Z` },
      { field: 'due', from: today, to: daysFromNow(2), at: `${today}T07:00:00.000Z` },
    ],
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Write blog post draft',
    category: 'personal',
    priority: 'medium',
    recurrence: 'none',
    dueDate: daysFromNow(3),
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Submit expense report',
    category: 'work',
    priority: 'high',
    recurrence: 'none',
    dueDate: today,
    completed: true,
    completedAt: new Date(Date.now() - 7200000).toISOString(),
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Research weekend hiking trails',
    category: 'personal',
    priority: 'low',
    recurrence: 'none',
    dueDate: daysFromNow(4),
    steps: [
      { id: createId('step'), title: 'Ask Sam which trails they liked', doneOn: today },
      { id: createId('step'), title: 'Check the weather for Saturday' },
    ],
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Read chapter 5 of current book',
    category: 'learning',
    priority: 'medium',
    recurrence: 'none',
    dueDate: today,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Water the plants',
    category: 'personal',
    priority: 'low',
    recurrence: 'weekly',
    // Overdue and unhandled: the state the "set aside" fix is about. Skipping
    // an occurrence that is already past files the decision under *its* date,
    // not today's, which used to drop the task out of every section at once:
    // no longer overdue because the due date had rolled forward, and not set
    // aside because today's log was empty. The demo had no overdue repeat at
    // all, so nothing here ever reached that path.
    dueDate: daysAgo(5),
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Language practice',
    category: 'learning',
    priority: 'low',
    recurrence: 'daily',
    // Skipped for today, so its due date has already rolled to tomorrow. Kept in
    // the seed because "set aside" is a state both task surfaces now show, and
    // a demo without one never exercises it.
    dueDate: daysFromNow(1),
    completed: false,
    completedAt: null,
    completionLog: [
      // With a reason from the shared list, so Task History can show one.
      { date: today, status: 'skipped', reason: 'no_time', completedAt: atTime(0, 8, 40) },
    ],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Reply to the school email',
    category: 'personal',
    priority: 'medium',
    recurrence: 'none',
    // Planned yesterday and not done: not overdue, since it was never a deadline.
    plannedOn: daysAgo(1),
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Pay the electricity bill',
    category: 'finance',
    priority: 'medium',
    recurrence: 'none',
    dueDate: today,
    // For after work: the Tasks tab puts it under "This evening".
    dueTime: 'evening',
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Learn to bake sourdough',
    category: 'learning',
    priority: 'none',
    recurrence: 'none',
    // Parked: no date, no plan, its own list.
    someday: true,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  },
  ...demoTaskHistory,
];

// Habits

/**
 * Ninety days of a habit at roughly `adherence` (0–1), ending in the state the
 * demo wants on screen today.
 *
 * The recent run is kept unbroken: a habit card's streak flame reads the last
 * few days, and a demo whose every streak is 1 shows nothing, while the misses
 * land in the older history, where they belong: a habit never once missed in
 * three months is not a demo, it's a fantasy. Deterministic, like the rest of
 * the record.
 */
function buildHistory(
  stream: number,
  adherence: number,
  recentStreak: number,
  doneToday: boolean,
  /** The weekdays the habit is scheduled on; every day when omitted. A
   *  Mon/Wed/Fri habit logged on a Tuesday made every demo screenshot of a
   *  non-daily habit wrong in a way real data would not be. */
  onWeekdays?: number[],
): string[] {
  const dates: string[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
    if (onWeekdays && !onWeekdays.includes(weekdayOf(i))) continue;
    const kept = i <= recentStreak || noise(stream, i) < adherence * 2 - 1;
    if (kept) dates.push(daysAgo(i));
  }
  if (doneToday) dates.push(today);
  return dates;
}

/**
 * The same, for a habit logged several times a day: `perDay` completions on
 * each kept day, and `todayCount` so far today (a partial ring on the Today
 * screen).
 */
function buildMultiHistory(
  stream: number,
  adherence: number,
  perDay: number,
  todayCount: number,
): string[] {
  const dates: string[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
    if (noise(stream, i) < adherence * 2 - 1) {
      // A day that happened but fell short is more honest than all-or-nothing.
      const count = noise(stream + 60, i) > 0.55 ? perDay - 2 : perDay;
      for (let n = 0; n < count; n++) dates.push(daysAgo(i));
    }
  }
  for (let n = 0; n < todayCount; n++) dates.push(today);
  return dates;
}

/** Days set aside on purpose, mostly lining up with the illness and travel
 *  markers, so the streak logic's excused/owned distinction is visible in the
 *  demo rather than only in the tests. */
function habitSkips(entries: [number, boolean, string, HabitSkipReason?][]): HabitSkip[] {
  return entries.map(([dayIndex, keepStreak, note, reason]) => ({
    date: daysAgo(dayIndex),
    keepStreak,
    note,
    ...(reason && { reason }),
    createdAt: atTime(dayIndex, 20, 30),
  }));
}

/**
 * When the demo's habits came into existence.
 *
 * They carry three months of completion history and were stamped `createdAt:
 * now`, which is a contradiction the app had no way to notice until the habit
 * roll-up started refusing to count days before a habit existed. A habit born
 * today has one scheduled day in any window, so every adherence row in the demo
 * read "1 of 10 scheduled days so far" while the history behind it showed
 * ninety. Matches how the routines were already seeded.
 */
const habitBorn = `${daysAgo(HISTORY_DAYS)}T06:00:00.000Z`;

export const demoHabits: Habit[] = [
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Morning meditation',
    description: '10 minutes of calm',
    // In minutes, so it can be timed (migration 0056).
    measure: { kind: 'minutes', target: 10, unit: 'min' },
    // An emoji, not a bundled icon: any emoji works as a habit's icon.
    icon: '🧘',
    color: '#7E9B8A',
    category: 'wellness',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: buildHistory(31, 0.88, 12, true),
    skips: habitSkips([
      [4, true, 'Flu', 'ill'],
      [18, true, 'Travelling', 'travelling'],
      [46, false, 'Slept through it', 'forgot'],
    ]),
    reminderEnabled: true,
    reminderTime: '07:00',
    archived: false,
    createdAt: habitBorn,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Exercise',
    description: '30 min movement',
    icon: 'barbell-outline',
    color: '#C29A3B',
    category: 'movement',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: buildHistory(32, 0.72, 5, true),
    skips: habitSkips([
      [4, true, 'Flu', 'ill'],
      [17, true, 'Rest day', 'chose_not_to'],
      [31, false, 'Ran out of day', 'no_time'],
    ]),
    reminderEnabled: true,
    reminderTime: '06:30',
    archived: false,
    createdAt: habitBorn,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Read',
    description: 'Feed the mind daily',
    icon: 'book-outline',
    color: '#6B86A8',
    category: 'learning',
    cadence: 'daily',
    targetPerPeriod: 1,
    // Measured in pages rather than ticked: the demo's measured habit.
    measure: { kind: 'amount', target: 20, unit: 'pages' },
    completedDates: buildHistory(33, 0.81, 8, false),
    reminderEnabled: false,
    archived: false,
    createdAt: habitBorn,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Drink water',
    description: 'Eight glasses a day',
    icon: 'water-outline',
    color: '#5E7A6A',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 8,
    // Full days behind, partway through today (3/8) to show the stepper ring.
    completedDates: buildMultiHistory(34, 0.9, 8, 3),
    reminderEnabled: false,
    archived: false,
    createdAt: habitBorn,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Journal',
    description: 'Write freely for 10 minutes',
    icon: 'pencil-outline',
    color: '#8A7CA8',
    category: 'focus',
    cadence: 'daily',
    targetPerPeriod: 1,
    // Six days running and not yet done today, with a gap before the run: log
    // it and the demo shows the seven-day milestone.
    completedDates: buildHistory(35, 0.64, 6, false).filter((d) => d !== daysAgo(7)),
    // No reason, on purpose: the oldest skip predates reasons, and the
    // read-back has to say "gave no reason" rather than file it under other.
    skips: habitSkips([[69, false, 'Not in the mood']]),
    reminderEnabled: true,
    reminderTime: '21:00',
    archived: false,
    createdAt: habitBorn,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Long walk',
    description: 'Somewhere green, no headphones',
    icon: 'walk-outline',
    color: '#6E8B6E',
    category: 'movement',
    // A weekly habit, so the demo shows a cadence that isn't "every day": the
    // ring counts three walks across the week, not one a day.
    cadence: 'weekly',
    targetPerPeriod: 3,
    unit: 'walks',
    completedDates: buildHistory(36, 0.45, 2, false),
    reminderEnabled: false,
    archived: false,
    createdAt: habitBorn,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Strength session',
    description: 'Gym: push, pull, legs',
    icon: 'barbell-outline',
    color: '#B5763F',
    category: 'movement',
    // Scheduled days rather than daily, so a habit that is simply *not due*
    // today appears in the demo: the case the Today filters exist for.
    cadence: 'specificDays',
    scheduleDays: [1, 3, 5],
    targetPerPeriod: 1,
    completedDates: buildHistory(37, 0.68, 0, false, [1, 3, 5]),
    reminderEnabled: true,
    reminderTime: '17:30',
    archived: false,
    createdAt: habitBorn,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Evening stretch',
    description: 'Five minutes on the floor',
    icon: 'body-outline',
    color: '#7C8AA5',
    category: 'wellness',
    // Set down three weeks ago, with its history kept, so the Archived list
    // and its Restore have something to show.
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: buildHistory(38, 0.6, 0, false).filter((d) => d < daysAgo(21)),
    reminderEnabled: false,
    archived: true,
    createdAt: habitBorn,
    updatedAt: `${daysAgo(21)}T21:00:00.000Z`,
  },
];

/** Two habits being broken (migration 0055), so the Quitting section, the
 *  counter and the slip heatmap have something to show. One is stopping
 *  outright; one is cutting down, with two a day allowed and the odd day over. */
demoHabits.push(
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'No phone in bed',
    description: 'Charger stays in the kitchen',
    icon: 'phone-portrait-outline',
    color: '#5B6B8C',
    category: 'wellness',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    kind: 'quit',
    allowance: 0,
    // Slips 38, 33, 27, 19 and 4 days ago: four days now, fifteen at best.
    slipLog: [38, 33, 27, 19, 4].map((d) => ({ date: daysAgo(d), at: atTime(d, 23, 10) })),
    createdAt: `${daysAgo(41)}T06:00:00.000Z`,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Fewer coffees',
    description: 'Two is plenty',
    icon: 'cafe-outline',
    color: '#8A6A4F',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    kind: 'quit',
    allowance: 2,
    slipLog: Array.from({ length: 25 }, (_, k) => 24 - k).flatMap((d) => {
      const cups = 1 + (noise(90, d) > -0.4 ? 1 : 0) + (noise(91, d) > 0.7 ? 1 : 0);
      return Array.from({ length: d === 0 ? 1 : cups }, (_, c) => ({
        date: daysAgo(d),
        at: atTime(d, 8 + c * 3, 15),
      }));
    }),
    createdAt: `${daysAgo(24)}T06:00:00.000Z`,
    updatedAt: now,
  },
);

/** Two habits with a target across a span other than a week, so "on pace"
 *  has something to say: a call twice a month, on the 6th and the 21st, one
 *  short in the month before last, and so far one this month, and swimming
 *  three times in every ten days, in stretches from the day it began. */
{
  const calls: string[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
    const date = daysAgo(i);
    const dom = Number(date.slice(8));
    const monthsBack =
      (Number(today.slice(0, 4)) - Number(date.slice(0, 4))) * 12 +
      Number(today.slice(5, 7)) -
      Number(date.slice(5, 7));
    if (dom === 6 || (dom === 21 && monthsBack !== 2)) {
      calls.push(date);
    }
  }
  // Every third day, which puts three or four in each stretch, except two
  // dropped six weeks back, so one stretch fell short and the run restarted.
  const swims: string[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
    if (i % 3 === 0 && i !== 42 && i !== 45) swims.push(daysAgo(i));
  }
  demoHabits.push(
    {
      id: createId('hab'),
      userId: DEMO_USER_ID,
      name: 'Call Gran',
      description: 'Sunday evenings, or whenever',
      icon: 'call-outline',
      color: '#B0708F',
      category: 'social',
      cadence: 'perMonth',
      targetPerPeriod: 2,
      completedDates: calls,
      reminderEnabled: false,
      reminderTime: '18:30',
      archived: false,
      createdAt: habitBorn,
      updatedAt: now,
    },
    {
      id: createId('hab'),
      userId: DEMO_USER_ID,
      name: 'Swim',
      description: 'Twenty lengths',
      icon: 'water-outline',
      color: '#4F8FA8',
      category: 'movement',
      cadence: 'perDays',
      intervalDays: 10,
      intervalStartDate: daysAgo(86),
      targetPerPeriod: 3,
      completedDates: swims,
      reminderEnabled: false,
      archived: false,
      createdAt: habitBorn,
      updatedAt: now,
    },
  );
}

/** A thirty-day challenge eleven days in (migration 0059): made today-ish,
 *  counting from when it started, one day missed, so the card says "Day 12
 *  of 30" and the detail screen "10 of 11 kept so far". */
demoHabits.push({
  id: createId('hab'),
  userId: DEMO_USER_ID,
  name: 'Cold shower',
  description: 'Thirty seconds at the end',
  icon: 'snow-outline',
  color: '#5E8FA8',
  category: 'health',
  cadence: 'daily',
  targetPerPeriod: 1,
  completedDates: [1, 2, 3, 4, 6, 7, 8, 9, 10, 11].map(daysAgo),
  reminderEnabled: false,
  reminderTime: 'morning',
  startDate: daysAgo(11),
  endDate: daysAgo(11 - 29),
  archived: false,
  createdAt: `${daysAgo(11)}T06:00:00.000Z`,
  updatedAt: now,
});

/** A few notes on the days, so the day sheet, History and the detail screen
 *  have some to show (migration 0057). */
{
  const note = (name: string, notes: [number, string][]) => {
    const habit = demoHabits.find((h) => h.name === name)!;
    habit.notes = Object.fromEntries(notes.map(([i, text]) => [daysAgo(i), text]));
  };
  note('Read', [
    [2, 'Finished the chapter on the train.'],
    [9, 'Too tired. Two pages and lights out.'],
  ]);
  note('Morning meditation', [[5, 'Restless. Counting breaths helped by the end.']]);
  note('No phone in bed', [[4, 'A late call, then scrolling.']]);
}

/** Journal used to be a weekday habit and has been every day for the last
 *  month, so the detail screen shows a schedule that changed, and the days
 *  before it are still read as weekdays. */
{
  const journal = demoHabits.find((h) => h.name === 'Journal')!;
  journal.scheduleLog = [
    {
      from: daysAgo(HISTORY_DAYS),
      cadence: 'specificDays',
      scheduleDays: [1, 2, 3, 4, 5],
      targetPerPeriod: 1,
    },
    { from: daysAgo(30), cadence: 'daily', targetPerPeriod: 1 },
  ];
}

/** A holiday three weeks ago: Exercise paused for five days, with nothing
 *  logged on them, so the heatmap and the rate show what a pause looks like. */
{
  const exercise = demoHabits.find((h) => h.name === 'Exercise')!;
  const from = daysAgo(24);
  const until = daysAgo(20);
  exercise.pauses = [{ from, until, reason: 'holiday', createdAt: `${daysAgo(26)}T19:00:00.000Z` }];
  exercise.completedDates = exercise.completedDates.filter((d) => d < from || d > until);
}

/**
 * When each demo habit was actually done, from the day completion timing began.
 *
 * Without it the demo could only ever show "When habits get done" as waiting.
 * Each habit lands near its own hour: meditation just after its 07:00
 * reminder, the journal late in the evening, reading at bedtime, with real
 * spread, and about one day in eight is ticked the next morning instead, so it
 * carries no time: the case the finding has to count without placing. Timing
 * "began" sixty days ago, so the older completions are untimed for the other
 * reason, and must not be called late.
 */
const TIMING_BEGAN = 60;
const USUAL_MINUTES: Record<string, number> = {
  'Morning meditation': 7 * 60 + 15,
  Exercise: 6 * 60 + 45,
  Read: 21 * 60 + 40,
  'Drink water': 8 * 60,
  Journal: 21 * 60 + 25,
  'Long walk': 12 * 60 + 30,
  'Strength session': 17 * 60 + 50,
  'Evening stretch': 22 * 60 + 30,
};
demoHabits.forEach((habit, h) => {
  const usual = USUAL_MINUTES[habit.name] ?? 12 * 60;
  const counts = new Map<string, number>();
  for (const date of habit.completedDates) counts.set(date, (counts.get(date) ?? 0) + 1);
  habit.completionLog = [...counts.entries()].flatMap(([date, n]) => {
    const ago = Math.round(
      (Date.parse(`${today}T00:00:00`) - Date.parse(`${date}T00:00:00`)) / 86400000,
    );
    if (ago > TIMING_BEGAN) return [];
    // Ticked the next morning on about one day in eight: no time recorded.
    if (noise(70 + h, ago) > 0.75 && ago > 0) return [];
    return Array.from({ length: n }, (_, k) => {
      const minutes = usual + k * 90 + Math.round(noise(80 + h, ago * 10 + k) * 25);
      return { date, at: atTime(ago, Math.floor(minutes / 60), minutes % 60) };
    });
  });
});

// Routines

function steps(items: [string, number, 'essential'?][]): RoutineStep[] {
  return items.map(([title, dur, essential]) => ({
    id: createId('step'),
    title,
    durationMinutes: dur,
    ...(essential && { essential: true }),
  }));
}

/** Days a routine was run to the end, and the handful set aside outright. The
 *  research dataset reads `completedDates`/`skippedDates` for its routine
 *  columns, so without these the baseline dashboard reports a flat 0% adherence
 *  for a user whose demo is *about* their morning routine. */
function routineHistory(stream: number, adherence: number): ISODateString[] {
  const dates: ISODateString[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
    if (noise(stream, i) < adherence * 2 - 1) dates.push(daysAgo(i));
  }
  return dates;
}

/**
 * When each of those runs actually began: the `start_log` from migration 0045.
 *
 * A start is only recorded for a day the routine ran, and the drift is skewed
 * late rather than centred: a demo where every morning begins exactly on the
 * hour would make the punctuality finding report a person nobody is, and would
 * hide the one thing the finding exists to show.
 */
function routineStarts(
  stream: number,
  dates: ISODateString[],
  plannedTime: string,
  spreadMinutes: number,
): RoutineStart[] {
  const [h, m] = plannedTime.split(':').map(Number);
  return dates.map((date, i) => {
    // [-1, 1] pushed late: about a quarter of runs land early.
    const drift = Math.round((noise(stream, i) * 0.5 + 0.35) * spreadMinutes);
    const at = new Date(`${date}T00:00:00`);
    at.setHours(h!, m! + drift, 0, 0);
    return { date, at: at.toISOString(), plannedTime };
  });
}

export const demoRoutines: Routine[] = [
  {
    id: createId('rtn'),
    userId: DEMO_USER_ID,
    name: 'Morning flow',
    type: 'morning',
    // "Out the door at eight": the start is worked back from its length.
    doneBy: '08:00',
    days: [],
    steps: steps([
      // Two essentials, so a rough morning's "Essentials" has something to
      // keep, with none marked, Lite mode never appeared in the demo.
      ['Wake up + make bed', 3, 'essential'],
      ['Meditation', 10],
      ['Stretch & movement', 15],
      ['Shower + get ready', 15, 'essential'],
      ['Healthy breakfast', 15],
      ["Review today's tasks", 5],
    ]),
    completedStepIds: [],
    completedDates: routineHistory(80, 0.78),
    skippedDates: [daysAgo(4), daysAgo(18), daysAgo(31)],
    active: true,
    // Back-dated to the start of the history. The roll-up refuses to count a day
    // before a routine existed, so a demo routine created "now" would report one
    // scheduled day and every finding would sit below its gate.
    createdAt: `${daysAgo(HISTORY_DAYS)}T06:00:00.000Z`,
    updatedAt: now,
  },
  {
    id: createId('rtn'),
    userId: DEMO_USER_ID,
    name: 'Wind-down',
    type: 'evening',
    startTime: '21:00',
    days: [],
    steps: steps([
      ['Put phone away', 1],
      ['Gratitude journal', 5],
      ['Read', 20],
      ['Skincare routine', 5],
      ['Lights out', 1],
    ]),
    completedStepIds: [],
    completedDates: routineHistory(81, 0.62),
    skippedDates: [daysAgo(17), daysAgo(46), daysAgo(69)],
    active: true,
    createdAt: `${daysAgo(HISTORY_DAYS)}T06:00:00.000Z`,
    updatedAt: now,
  },
];

// Mark some morning steps as done today
const morningRoutine = demoRoutines[0]!;
const eveningRoutine = demoRoutines[1]!;
morningRoutine.completedStepIds = morningRoutine.steps.slice(0, 3).map((s) => s.id);
morningRoutine.lastCompletedOn = today;

// A third routine that exists mainly to be run *instead of* the morning one:
// the rough-day Plan B, and the only way the substitution finding has anything
// to describe.
const resetRoutine: Routine = {
  id: createId('rtn'),
  userId: DEMO_USER_ID,
  name: 'Ten-minute reset',
  type: 'morning',
  // No day of its own (migration 0062): it appears when it stands in for
  // something, or when it is chosen. It used to borrow Sundays for want of it.
  days: [],
  onDemand: true,
  steps: steps([
    ['Make the bed', 2],
    ['Two minutes of breathing', 2],
    ['Glass of water', 1],
    ['One line in the journal', 5],
  ]),
  completedStepIds: [],
  active: true,
  createdAt: `${daysAgo(HISTORY_DAYS)}T06:00:00.000Z`,
  updatedAt: now,
};
demoRoutines.push(resetRoutine);
morningRoutine.backupRoutineId = resetRoutine.id;

// Habit stacking: the morning's Meditation step counts toward the Morning
// meditation habit, so ticking one logs the other.
const meditationStep = morningRoutine.steps.find((s) => s.title === 'Meditation')!;
meditationStep.habit = { id: demoHabits.find((h) => h.name === 'Morning meditation')!.id };
// A step's details, so the demo shows each: an emoji, a note and a link on the
// meditation, a stretch on Mondays, Wednesdays and Fridays only, and a review
// that is optional, done most mornings, never asked for.
Object.assign(meditationStep, {
  emoji: '🧘',
  note: 'Ten slow breaths before anything else.',
  url: 'https://www.youtube.com/results?search_query=10+minute+guided+meditation',
});
morningRoutine.steps.find((s) => s.title === 'Shower + get ready')!.emoji = '🚿';
morningRoutine.steps.find((s) => s.title === 'Stretch & movement')!.days = [1, 3, 5];
morningRoutine.steps.find((s) => s.title === "Review today's tasks")!.optional = true;
// Its own reminder: ten minutes before the start, and a nudge a quarter of an
// hour after it if it hasn't begun.
morningRoutine.reminder = { enabled: true, leadMinutes: 10, followUpMinutes: 15 };
// Why two of its skipped mornings were let go (migration 0064); the third was
// skipped without a word, which is a record too.
morningRoutine.skipLog = [
  { date: daysAgo(31), reason: 'travelling' },
  { date: daysAgo(4), reason: 'ill', note: 'Slept through, head cold.' },
] satisfies Routine['skipLog'];

// Four rough mornings where the short routine took over. Recorded as
// substitutions, not skips: the slot was used.
const swapDays = [daysAgo(6), daysAgo(13), daysAgo(24), daysAgo(38)];
morningRoutine.swapLog = swapDays.map((date) => ({
  date,
  withRoutineId: resetRoutine.id,
  at: `${date}T07:20:00.000Z`,
}));
// A day that was replaced, or skipped, was not also completed, or the record
// contradicts itself the moment anything reads both.
const morningNotRun = new Set([...swapDays, ...(morningRoutine.skippedDates ?? [])]);
morningRoutine.completedDates = (morningRoutine.completedDates ?? []).filter(
  (d) => !morningNotRun.has(d),
);
eveningRoutine.completedDates = (eveningRoutine.completedDates ?? []).filter(
  (d) => !(eveningRoutine.skippedDates ?? []).includes(d),
);
resetRoutine.completedDates = swapDays;
resetRoutine.startLog = routineStarts(84, swapDays, '07:00', 40).map((e) => ({
  ...e,
  insteadOfRoutineId: morningRoutine.id,
}));

/**
 * Mornings that began and stopped part-way: started, two or three steps
 * ticked, never finished. Drawn only from days the routine was not otherwise
 * run, skipped or replaced, so the record does not contradict itself. Without
 * them every run that began also finished, and the stopping point and each
 * step's rate had nothing to describe.
 */
function partialRuns(routine: Routine, stream: number, share: number): ISODateString[] {
  const taken = new Set([
    ...(routine.completedDates ?? []),
    ...(routine.skippedDates ?? []),
    ...(routine.swapLog ?? []).map((s) => s.date),
  ]);
  const dates: ISODateString[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
    const date = daysAgo(i);
    if (!taken.has(date) && noise(stream, i) < share * 2 - 1) dates.push(date);
  }
  return dates;
}
const morningPartial = partialRuns(morningRoutine, 86, 0.5);
/** How many steps each part-way morning got through before it stopped. */
const morningStops = new Map(
  morningPartial.map((date, i) => [date, noise(87, i) > 0.2 ? 3 : 2] as const),
);

// Start times for the two main routines. The morning runs late and spread; the
// wind-down is tighter, which is the kind of contrast the view exists to show.
morningRoutine.startLog = [
  ...routineStarts(82, morningRoutine.completedDates, '07:00', 55),
  ...routineStarts(88, morningPartial, '07:00', 55),
].sort((a, b) => a.date.localeCompare(b.date));
eveningRoutine.startLog = routineStarts(83, eveningRoutine.completedDates ?? [], '21:00', 25);

/**
 * Step decisions with real gaps between them, for every finished run.
 *
 * Each step takes its planned time stretched by a run-to-run factor: the
 * stretch and the shower overrun, the one-minute steps do not, and every
 * fifth run is batch-ticked at the end instead, which is how a routine gets
 * logged on a busy morning and the case the timing refuses to read as five
 * steps taking no time. Without a step log the run-length finding could only
 * ever say it was waiting.
 */
function stepLog(
  routine: Routine,
  stream: number,
  overrun: (step: RoutineStep) => number,
  options: {
    /** Steps decided before a part-way run stopped, by date. */
    stops?: Map<ISODateString, number>;
    /** The one step that gets skipped on some runs, and how often. */
    skips?: { title: string; share: number };
  } = {},
): RoutineStepEvent[] {
  return (routine.startLog ?? []).flatMap((start, run) => {
    const decided = options.stops?.get(start.date) ?? routine.steps.length;
    const batch = run % 5 === 4;
    let clock = new Date(start.at).getTime();
    const skipped = routine.steps.map(
      (step) =>
        options.skips?.title === step.title &&
        noise(stream + 50, run) < options.skips.share * 2 - 1,
    );
    // A skipped step is a tap, not the step's time.
    const minutesFor = routine.steps.map((step, i) =>
      skipped[i]
        ? 0.3
        : Math.max(
            0.5,
            (step.durationMinutes ?? 2) * overrun(step) * (1 + noise(stream + i, run) * 0.2),
          ),
    );
    const total = minutesFor.reduce((sum, m) => sum + m, 0);
    return routine.steps.slice(0, decided).map((step, i) => {
      clock = batch
        ? new Date(start.at).getTime() + total * 60000 + i * 3000
        : clock + minutesFor[i]! * 60000;
      return {
        date: start.date,
        stepId: step.id,
        status: skipped[i] ? ('skipped' as const) : ('completed' as const),
        at: new Date(clock).toISOString(),
      };
    });
  });
}
// The stretch is the step a rushed morning drops, and reading the one a late
// evening does: each skipped on finished runs too, which a stopping point
// alone would never show.
morningRoutine.stepLog = stepLog(
  morningRoutine,
  90,
  (step) => ((step.durationMinutes ?? 0) >= 15 ? 1.35 : 1),
  { stops: morningStops, skips: { title: 'Stretch & movement', share: 0.25 } },
);
eveningRoutine.stepLog = stepLog(eveningRoutine, 95, (step) => (step.title === 'Read' ? 1.25 : 1), {
  skips: { title: 'Read', share: 0.3 },
});

/**
 * This morning, under way: begun at 07:05 (or half an hour ago, this early),
 * three steps done. The three used to be ticked with no start and no step log
 * behind them, so the player asked for a start time over a run it showed in
 * progress, and "Stop here" had no run to stop.
 */
{
  const midnight = new Date(`${today}T00:00:00`).getTime();
  const sevenOhFive = midnight + (7 * 60 + 5) * 60000;
  const begun = new Date(Math.max(midnight, Math.min(sevenOhFive, Date.now() - 30 * 60000)));
  morningRoutine.startedAt = begun.toISOString();
  morningRoutine.startLog = [
    ...(morningRoutine.startLog ?? []),
    { date: today, at: begun.toISOString(), plannedTime: '07:00' },
  ];
  let clock = begun.getTime();
  morningRoutine.stepLog = [
    ...(morningRoutine.stepLog ?? []),
    ...morningRoutine.steps.slice(0, 3).map((step) => {
      clock += (step.durationMinutes ?? 2) * 60000;
      return {
        date: today,
        stepId: step.id,
        status: 'completed' as const,
        at: new Date(clock).toISOString(),
      };
    }),
  ];
}

/**
 * The pages behind the demo's measured habit: each completed day made of one
 * or two sittings that reach twenty, a few days read part-way and left short,
 * and today begun, twelve pages so far, so the ring shows a day in progress.
 */
{
  const reading = demoHabits.find((h) => h.name === 'Read')!;
  const done = new Set(reading.completedDates);
  const log: HabitAmount[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
    const date = daysAgo(i);
    if (done.has(date)) {
      if (noise(91, i) > 0)
        log.push({ date, value: 20 + Math.round(noise(92, i) * 5 + 5), at: null });
      else log.push({ date, value: 12, at: null }, { date, value: 10, at: null });
    } else if (noise(93, i) > 0.4) {
      // Read, but not all twenty: a day short of the target is not a day done.
      log.push({ date, value: 6 + Math.round((noise(94, i) + 1) * 4), at: null });
    }
  }
  log.push({ date: today, value: 12, at: `${today}T07:45:00.000Z` });
  reading.amountLog = log;
}

/** The minutes behind the meditation: ten to fifteen on each day it was done,
 *  a few short sits on days it was not, and this morning's twelve. */
{
  const meditation = demoHabits.find((h) => h.name === 'Morning meditation')!;
  const done = new Set(meditation.completedDates);
  const log: HabitAmount[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
    const date = daysAgo(i);
    if (done.has(date)) {
      log.push({ date, value: 10 + Math.round((noise(97, i) + 1) * 2.5), at: null });
    } else if (noise(98, i) > 0.5) {
      log.push({ date, value: 4 + Math.round((noise(99, i) + 1) * 2), at: null });
    }
  }
  // This morning's sit was the Meditation step in Morning flow: the habit's
  // card says so.
  log.push({
    date: today,
    value: 12,
    at: atTime(0, 7, 12),
    via: { routineId: morningRoutine.id, stepId: meditationStep.id },
  });
  meditation.amountLog = log;
}

// Morning mindset

const INTENTIONS = [
  'One thing at a time, properly.',
  'Protect the first two hours.',
  'Be generous with attention today.',
  'Move the big rock before lunch.',
  'Slow is fine. Stopping is not.',
  'Say the true thing kindly.',
];

const GRATITUDES = [
  ['Coffee on the stoep', 'A quiet inbox', 'My sister called'],
  ['Rain overnight', 'The dog', 'Finished the hard thing'],
  ['Slept through', 'Sunlight at 6am', 'A kind message'],
  ['Fresh bread', 'A walk with no phone', 'Old friends'],
  ['Health', 'Work that interests me', 'Saturday'],
  ['A tidy desk', 'Cold water', 'Someone made me laugh'],
];

const AFFIRMATIONS = [
  'I am building a life I love, one day at a time.',
  'Progress matters more than perfection.',
];

/** Two months of completed morning rituals, what History reads, and what the
 *  research dataset counts as ritual coverage. The two most recent days are
 *  written by hand below; these fill in behind them. */
const demoMorningHistory: MorningEntry[] = (() => {
  const entries: MorningEntry[] = [];
  for (let i = 2; i < 60; i++) {
    if (MISSED_RITUAL_DAYS.has(i) || SKIPPED_MORNINGS.includes(i)) continue;
    entries.push({
      id: createId('morn'),
      userId: DEMO_USER_ID,
      date: daysAgo(i),
      gratitudeList: GRATITUDES[i % GRATITUDES.length]!,
      affirmationsUsed: [AFFIRMATIONS[i % AFFIRMATIONS.length]!],
      customAffirmations: [],
      dailyIntention: INTENTIONS[i % INTENTIONS.length]!,
      createdAt: atTime(i, 7, 15),
    });
  }
  return entries;
})();

export const demoMorning: MorningEntry[] = [
  {
    id: createId('morn'),
    userId: DEMO_USER_ID,
    date: today,
    gratitudeList: ['A peaceful morning', 'Good coffee', 'Supportive friends'],
    affirmationsUsed: ['I am building a life I love, one day at a time.'],
    customAffirmations: [],
    dailyIntention: 'Stay present and finish the project proposal with focus.',
    createdAt: now,
  },
  {
    id: createId('morn'),
    userId: DEMO_USER_ID,
    date: daysAgo(1),
    gratitudeList: ['Sunshine', 'A good book', 'My health'],
    affirmationsUsed: ['Progress matters more than perfection.'],
    customAffirmations: [],
    dailyIntention: 'Be kind to myself, even if the day gets messy.',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
  ...demoMorningHistory,
];

// Reflections

const WENT_WELL = [
  'Deep work before the inbox. It held.',
  'Walked instead of scrolling at lunch.',
  'Said no to one thing and meant it.',
  'Cooked properly rather than grazing.',
  'Asked for help early instead of late.',
];

const CHALLENGED = [
  'Afternoon slump swallowed an hour.',
  'Too many small interruptions.',
  'Went to bed later than I meant to.',
  'Started three things, finished one.',
  'Let a small annoyance run the evening.',
];

const LEARNED = [
  'The first hour sets the whole day.',
  'A walk is a reset, not a break.',
  'Writing it down stops me re-deciding it.',
  'Tired is a signal, not a failing.',
  'Momentum beats motivation.',
];

/** The evening half of the record, behind the two hand-written days below. */
const demoReflectionHistory: Reflection[] = (() => {
  const entries: Reflection[] = [];
  for (let i = 3; i < 60; i++) {
    if (MISSED_RITUAL_DAYS.has(i) || SKIPPED_EVENINGS.includes(i)) continue;
    const lived = noise(70, i) > 0.35 ? 'yes' : noise(71, i) > -0.4 ? 'partly' : 'no';
    entries.push({
      id: createId('ref'),
      userId: DEMO_USER_ID,
      date: daysAgo(i),
      intentionLived: lived,
      wentWell: WENT_WELL[i % WENT_WELL.length]!,
      challenged: CHALLENGED[i % CHALLENGED.length]!,
      learned: LEARNED[i % LEARNED.length]!,
      createdAt: atTime(i, 21, 45),
    });
  }
  return entries;
})();

export const demoReflections: Reflection[] = [
  {
    id: createId('ref'),
    userId: DEMO_USER_ID,
    date: daysAgo(1),
    intentionLived: 'partly',
    wentWell: 'Got through most tasks. Had a great workout.',
    challenged: 'Got distracted in the afternoon by social media.',
    learned: 'Turning off notifications during deep work really helps.',
    note: 'Tomorrow: phone in another room during focus blocks.',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: createId('ref'),
    userId: DEMO_USER_ID,
    date: daysAgo(2),
    intentionLived: 'yes',
    wentWell: 'Completed the morning routine fully. Cooked a nice dinner.',
    challenged: 'Energy dipped after lunch. Need a better midday routine.',
    learned: 'A short walk after lunch restores focus.',
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  ...demoReflectionHistory,
];

// Baseline instrument data
//
// Everything above is "what today looks like". This section is the *record*,
// three months of it, and it exists because half the product is unreadable
// without one: History has nothing to show, the baseline dashboard's coverage
// panel divides by zero, and every finding on Analytics sits below its evidence
// gate (`utils/analytics/gate.ts` wants 20 observations to name a time-of-day
// peak, and 6 per weekday to name a weekday). Ninety days clears all of them.
//
// The numbers are generated, not typed out, but they are **deterministic**,
// see `noise` below. The demo therefore looks the same on every load, which is
// what makes a screenshot, a bug report or a design review about it mean
// anything.

/** The day's underlying mood, before slot and measure effects. 1–10. */
function moodBase(dayIndex: number): number {
  const weekday = weekdayOf(dayIndex);
  const weekend = weekday === 0 || weekday === 6;
  // A gentle upward drift toward the present: three months of a life that is
  // slowly going better, which is the story the rest of the demo tells.
  const trend = (HISTORY_DAYS - dayIndex) / HISTORY_DAYS;
  return (
    6.1 + trend * 0.9 + (weekend ? 0.7 : 0) + (weekday === 1 ? -0.6 : 0) + noise(1, dayIndex) * 1.1
  );
}

/** Sleep quality for the night before `dayIndex`. Drives energy and restedness,
 *  so the morning measures hang together instead of being three independent
 *  random walks. */
function sleepBase(dayIndex: number): number {
  const weekday = weekdayOf(dayIndex);
  return 6.4 + (weekday === 0 ? 0.9 : 0) + noise(2, dayIndex) * 1.4;
}

function stressBase(dayIndex: number): number {
  const weekday = weekdayOf(dayIndex);
  const weekend = weekday === 0 || weekday === 6;
  return 4.6 - (weekend ? 1.3 : 0) + noise(3, dayIndex) * 1.5;
}

/**
 * An occasional unanswered item.
 *
 * The store's one hard rule is that a measure nobody answered stays `null` and
 * is never defaulted to a mid-scale number. A demo where every field is always
 * filled hides the case the analysis code most needs to handle, so roughly one
 * item in twelve is left blank.
 */
function answered(stream: number, dayIndex: number): boolean {
  return noise(stream + 40, dayIndex) > -0.84;
}

/** Check-ins answered in a rush: under a second a question. */
const RUSHED_CHECK_IN_DAYS = new Set([3, 11, 26, 40]);

/**
 * How long a demo check-in took, in milliseconds, or null.
 *
 * Seeded with the practice effect every daily instrument shows: about five
 * seconds a question three months ago, settling to about two and a half now.
 * Without it the pace finding would describe a flat line no real person
 * produces, and its "check-ins usually get quicker" caveat would have nothing
 * to be a caveat about. Every ninth day is interrupted (null), one morning was
 * left open on the table, and a handful went far faster than the person's own
 * pace.
 */
function demoDuration(dayIndex: number, slot: StateSlot, answered: number): number | null {
  if (dayIndex % 9 === 5) return null;
  if (dayIndex === 22 && slot === 'morning') return 20 * 60 * 1000;
  const perItem = RUSHED_CHECK_IN_DAYS.has(dayIndex)
    ? 0.9
    : 2.4 + 2.6 * (dayIndex / HISTORY_DAYS) + noise(40 + slot.length, dayIndex) * 0.4;
  return Math.round(answered * perItem * 1000);
}

function stateEntry(
  dayIndex: number,
  slot: StateSlot,
  values: Partial<Record<StateMeasure, number | null>>,
): DailyStateCheckIn {
  const date = daysAgo(dayIndex);
  const recordedAt =
    slot === 'morning'
      ? atTime(dayIndex, 7, 20)
      : slot === 'midday'
        ? atTime(dayIndex, 13, 10)
        : atTime(dayIndex, 21, 40);
  const blank: Record<StateMeasure, number | null> = {
    mood: null,
    energy: null,
    stress: null,
    anxiety: null,
    connection: null,
    motivation: null,
    sleepQuality: null,
    restedness: null,
    loneliness: null,
    lifeSatisfaction: null,
    selfEfficacy: null,
    selfTrust: null,
    agency: null,
    meaning: null,
  };
  return {
    id: createId('state'),
    userId: DEMO_USER_ID,
    eventDate: date,
    slot,
    recordedAt,
    timezone: 'Africa/Johannesburg',
    source: 'manual',
    durationMs: demoDuration(dayIndex, slot, Object.values(values).filter((v) => v != null).length),
    ...blank,
    ...values,
    createdAt: recordedAt,
    updatedAt: recordedAt,
  };
}

/** Ninety days of morning, midday and evening check-ins: the research
 *  instrument's actual output, and the input every panel on the baseline
 *  dashboard reads. */
export const demoDailyState: DailyStateCheckIn[] = (() => {
  const entries: DailyStateCheckIn[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
    if (MISSED_RITUAL_DAYS.has(i)) continue;
    const mood = moodBase(i);
    const sleep = sleepBase(i);
    const stress = stressBase(i);

    if (!SKIPPED_MORNINGS.includes(i)) {
      entries.push(
        stateEntry(i, 'morning', {
          mood: clamp10(mood - 0.2),
          // Morning energy is mostly last night's sleep, plus a little of the
          // day's own mood: the relationship a reader should be able to see.
          energy: clamp10(sleep * 0.7 + mood * 0.3 - 0.3),
          stress: clamp10(stress - 0.4),
          anxiety: answered(1, i) ? clamp10(stress - 0.9 + noise(4, i)) : null,
          motivation: clamp10(mood * 0.6 + 2.6 + noise(5, i) * 0.8),
          sleepQuality: clamp10(sleep),
          restedness: clamp10(sleep - 0.4 + noise(6, i) * 0.6),
          // The one measure answered by habit: a 6 on most mornings, whatever
          // the day. The same-answer check on the record view exists for this.
          connection: answered(2, i)
            ? noise(21, i) > -0.4
              ? 6
              : clamp10(6.2 + noise(7, i) * 1.5)
            : null,
        }),
      );
    }

    // The middle of the day: the momentary block only, which is all the midday
    // slot asks. Sits between the two bookends in time and in value, so the
    // day-shape card has a real point to draw there rather than interpolating
    // across ten hours of nothing.
    if (!SKIPPED_MIDDAYS.includes(i)) {
      entries.push(
        stateEntry(i, 'midday', {
          mood: clamp10(mood + 0.1 + noise(17, i) * 0.6),
          // The afternoon dip the low-point finding exists to notice.
          energy: clamp10(mood * 0.35 + 2.4 + noise(18, i) * 0.9),
          stress: clamp10(stress + 0.3 + noise(19, i) * 0.7),
          anxiety: answered(8, i) ? clamp10(stress - 0.6 + noise(20, i)) : null,
        }),
      );
    }

    if (!SKIPPED_EVENINGS.includes(i)) {
      entries.push(
        stateEntry(i, 'evening', {
          // Evenings run a little warmer than mornings in this dataset, which
          // is what gives the day-shape card something to draw.
          mood: clamp10(mood + 0.5),
          energy: clamp10(mood * 0.4 + 3.0 + noise(8, i) * 0.9),
          stress: clamp10(stress - 1.0),
          anxiety: answered(3, i) ? clamp10(stress - 1.4 + noise(9, i)) : null,
          loneliness: answered(4, i) ? clamp10(3.6 - noise(10, i) * 1.4) : null,
          lifeSatisfaction: clamp10(mood * 0.5 + 3.4 + noise(11, i) * 0.7),
          selfEfficacy: clamp10(mood * 0.45 + 3.7 + noise(12, i) * 0.8),
          selfTrust: answered(5, i) ? clamp10(mood * 0.4 + 4.0 + noise(13, i) * 0.7) : null,
          agency: clamp10(mood * 0.45 + 3.6 + noise(14, i) * 0.9),
          meaning: answered(6, i) ? clamp10(mood * 0.5 + 3.5 + noise(15, i) * 0.8) : null,
          connection: answered(7, i) ? clamp10(6.4 + noise(16, i) * 1.6) : null,
        }),
      );
    }
  }
  return entries;
})();

// Quick mood check-ins

const DEMO_EMOTIONS: Emotion[][] = [
  ['calm', 'focused'],
  ['happy', 'grateful'],
  ['tired'],
  ['anxious', 'overwhelmed'],
  ['hopeful', 'energised'],
  ['frustrated', 'restless'],
  ['calm'],
  ['grateful', 'happy', 'calm'],
];

/**
 * Two or three check-ins a day, at the hours a person actually reaches for
 * their phone.
 *
 * The times matter as much as the values: the day-shape card and the
 * time-of-day findings bucket by hour, and a dataset where every check-in
 * landed at 09:00 can only ever draw a single point.
 */
export const demoMoodCheckIns: MoodCheckIn[] = (() => {
  const checkIns: MoodCheckIn[] = [];
  const slots: [number, number][] = [
    [9, 25],
    [13, 50],
    [19, 15],
  ];
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
    if (MISSED_RITUAL_DAYS.has(i)) continue;
    const mood = moodBase(i);
    const stress = stressBase(i);
    slots.forEach(([hour, minute], slotIndex) => {
      // The midday slot is the one people skip, so it is present about two days
      // in three, which is also what makes the buckets differ in size.
      if (slotIndex === 1 && noise(17, i) < -0.3) return;
      // A dip through the early afternoon, recovering by evening.
      const shift = slotIndex === 0 ? -0.1 : slotIndex === 1 ? -0.8 : 0.6;
      checkIns.push({
        id: createId('mood'),
        userId: DEMO_USER_ID,
        timestamp: atTime(i, hour, minute),
        date: daysAgo(i),
        mood: clamp10(mood + shift + noise(18 + slotIndex, i) * 0.7),
        moodScale: 10,
        emotions: DEMO_EMOTIONS[(i + slotIndex) % DEMO_EMOTIONS.length]!,
        energy: clamp10(mood * 0.5 + 3.2 + shift + noise(21 + slotIndex, i) * 0.8),
        stress: clamp10(stress + (slotIndex === 1 ? 0.6 : -0.3) + noise(24 + slotIndex, i) * 0.8),
        note: i === 2 && slotIndex === 2 ? 'Long day, but it ended well.' : undefined,
      });
    });
  }
  return checkIns;
})();

// Day context (what explains an outlier)

function context(dayIndex: number, kind: DayContextKind, note: string): DayContext {
  return {
    id: createId('ctx'),
    userId: DEMO_USER_ID,
    date: daysAgo(dayIndex),
    kind,
    note,
    createdAt: atTime(dayIndex, 20, 0),
    updatedAt: atTime(dayIndex, 20, 0),
  };
}

/** The markers that explain the gaps above. Without these the missing days read
 *  as carelessness; with them they read as a life. */
export const demoDayContext: DayContext[] = [
  context(4, 'illness', 'Flu, slept most of the day'),
  context(17, 'travel', 'Red-eye to Cape Town'),
  context(18, 'travel', 'Conference, back-to-back sessions'),
  context(19, 'travel', 'Flight home, landed late'),
  context(31, 'deadline', 'Proposal due, worked past midnight'),
  context(46, 'social', 'Wedding'),
  context(55, 'good_event', 'Offer accepted on the flat'),
  context(69, 'conflict', 'Difficult conversation at work'),
  context(83, 'holiday', 'Long weekend away'),
];

// Ritual skips (missingness, recorded)

/** Explicit "not today" on a ritual, keyed by date the way the store holds it.
 *  A skipped ritual is a *decision*; a missing one is an absence, and the
 *  research dataset keeps the two apart. */
export const demoRitualSkips: Record<string, SkippableRitual[]> = (() => {
  const skips: Record<string, SkippableRitual[]> = {};
  for (const i of SKIPPED_MORNINGS) skips[daysAgo(i)] = ['morning'];
  for (const i of SKIPPED_EVENINGS) {
    skips[daysAgo(i)] = [...(skips[daysAgo(i)] ?? []), 'evening'];
  }
  return skips;
})();

/**
 * What the app knew about each day, apart from its content.
 *
 * Opened on all but four days, and three of the unrecorded days closed the
 * morning after. Without this the demo's coverage finding can only say how many
 * days were blank; with it, it can say which of them were answered and which the
 * app was not there for.
 */
export const demoAppDays: Record<string, AppDay> = (() => {
  const days: Record<string, AppDay> = {};
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
    const date = daysAgo(i);
    const opened = !UNOPENED_DAYS.has(i);
    days[date] = {
      date,
      ...(opened && {
        firstOpenAt: atTime(i, 7, 15),
        lastOpenAt: atTime(i, 21, 55),
      }),
      // Closed the next morning, which is when the app offers it.
      ...(CLOSED_DAYS.includes(i) && { closedAt: atTime(i - 1, 8, 5) }),
    };
  }
  return days;
})();

/**
 * What a watch would have recorded, drawn from the same nights and moods as the
 * check-ins. Two nights it was left on the charger, so the gaps show too.
 */
export const demoHealth: Record<string, HealthDay> = (() => {
  const days: Record<string, HealthDay> = {};
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
    const date = daysAgo(i);
    const sleep = sleepBase(i);
    const asleep = Math.round(330 + sleep * 15 + noise(50, i) * 20);
    const bedtime = Math.round(-50 + noise(51, i) * 35);
    const awake = Math.round(14 + noise(52, i) * 8);
    const deep = Math.round(asleep * (0.15 + noise(53, i) * 0.03));
    const rem = Math.round(asleep * (0.22 + noise(54, i) * 0.03));
    const ran = weekdayOf(i) === 6 || weekdayOf(i) === 3;
    // Today is half over.
    const soFar = i === 0 ? 0.5 : 1;
    const steps = Math.round((7200 + noise(55, i) * 2600 + (ran ? 3500 : 0)) * soFar);
    days[date] = {
      date,
      metrics: {
        ...(i !== 12 &&
          i !== 37 && {
            asleep,
            deep,
            rem,
            core: asleep - deep - rem,
            awake,
            bedtime,
            wakeTime: bedtime + asleep + awake,
            respiratoryRate: 14.6 + noise(56, i) * 0.6,
          }),
        steps,
        distance: steps * 0.00072,
        flights: Math.round((7 + noise(57, i) * 4) * soFar),
        activeEnergy: Math.round(steps * 0.048),
        exercise: Math.round((ran ? 38 : 16) + noise(58, i) * 9),
        restingHeartRate: Math.round(
          59 - ((HISTORY_DAYS - i) / HISTORY_DAYS) * 3 + noise(59, i) * 2,
        ),
        heartRateVariability: Math.round(46 + noise(60, i) * 11),
        ...(i % 7 === 2 && { weight: 67.4 + noise(61, i) * 0.5 }),
      },
      workouts: ran
        ? [{ id: `demo-run-${i}`, name: 'Running', start: '07:10', minutes: 31, km: 5 }]
        : [],
    };
  }
  return days;
})();

// Events on the plan

/** A few dated markers so the Plan timeline has something on it besides the
 *  user's own routines. */
export const demoEvents: DayEvent[] = [
  { id: createId('evt'), date: today, title: 'Team stand-up', createdAt: now },
  { id: createId('evt'), date: today, title: 'Physio, 17:30', createdAt: now },
  { id: createId('evt'), date: daysFromNow(1), title: 'Coffee with Sam', createdAt: now },
  { id: createId('evt'), date: daysFromNow(2), title: 'Dentist', createdAt: now },
  { id: createId('evt'), date: daysFromNow(6), title: 'Parkrun', createdAt: now },
  { id: createId('evt'), date: daysAgo(3), title: 'Quarterly review', createdAt: now },
];
