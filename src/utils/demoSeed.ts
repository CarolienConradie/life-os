import { DEMO_USER_ID } from '@/constants/demo';
import type { DayEvent } from '@/store/eventsStore';
import type {
  CoreValue,
  DailyStateCheckIn,
  DayContext,
  DayContextKind,
  Emotion,
  Goal,
  Habit,
  HabitSkip,
  ISODateString,
  Milestone,
  MoodCheckIn,
  MorningEntry,
  PeriodEntry,
  Reflection,
  Routine,
  RoutineStart,
  RoutineStep,
  SkippableRitual,
  StateMeasure,
  StateSlot,
  Task,
  UserProfile,
  WellnessCheckIn,
} from '@/types';

import { createId } from './id';
const now = new Date().toISOString();

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

const today = daysAgo(0);

/** Days of history the instrument surfaces get. Chosen to clear the widest
 *  evidence gate (`weekdayClaim`: 6 observations per weekday ≈ 6 weeks) with
 *  room for the gaps below. */
const HISTORY_DAYS = 90;

/**
 * Deterministic value noise — mulberry32 keyed by (stream, day).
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
 * would leave the coverage panel — the one thing the baseline dashboard asks
 * you to read *first* — with nothing to say. These line up with the day-context
 * markers below: the flu, the trip, the deadline crunch.
 */
const MISSED_RITUAL_DAYS = new Set([4, 17, 18, 19, 31, 46, 47, 55, 68, 69, 70, 83]);

/** Days where the ritual was explicitly set aside rather than silently dropped
 *  — the distinction the missingness layer exists to record. */
const SKIPPED_MORNINGS = [4, 31, 68];
const SKIPPED_EVENINGS = [17, 46, 69];
/** The midday slot is the newest prompt and the easiest to let slide, so it is
 *  seeded thinner than the bookends — roughly two days in three. */
const SKIPPED_MIDDAYS = [1, 5, 8, 11, 14, 20, 23, 27, 33, 38, 44, 51, 57, 62, 66, 74, 79, 86];

// ── Profile ──────────────────────────────────────────────────────────────────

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
  visionStatement: 'Living with intention, creativity, and deep connection.',
  customCategories: { task: [], habit: [], routine: [] },
  onboardingComplete: true,
  createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
  updatedAt: now,
};

// ── Values ───────────────────────────────────────────────────────────────────

export const demoValues: CoreValue[] = [
  {
    id: createId('val'),
    userId: DEMO_USER_ID,
    name: 'Growth',
    order: 0,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('val'),
    userId: DEMO_USER_ID,
    name: 'Health',
    order: 1,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('val'),
    userId: DEMO_USER_ID,
    name: 'Creativity',
    order: 2,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('val'),
    userId: DEMO_USER_ID,
    name: 'Connection',
    order: 3,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('val'),
    userId: DEMO_USER_ID,
    name: 'Simplicity',
    order: 4,
    createdAt: now,
    updatedAt: now,
  },
];

// ── Tasks ────────────────────────────────────────────────────────────────────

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
 * two after they were due, because that is what the latency measure is *for* —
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

export const demoTasks: Task[] = [
  {
    id: createId('task'),
    userId: DEMO_USER_ID,
    title: 'Prepare weekly meal plan',
    category: 'health',
    priority: 'medium',
    recurrence: 'weekly',
    dueDate: today,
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
    // looks like — every other seed task is date-only.
    dueTime: '09:00',
    reminderEnabled: true,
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
    // Overdue and unhandled — the state the "set aside" fix is about. Skipping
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
    completionLog: [{ date: today, status: 'skipped', completedAt: atTime(0, 8, 40) }],
    createdAt: now,
    updatedAt: now,
  },
  ...demoTaskHistory,
];

// ── Habits ────────────────────────────────────────────────────────────────────

/**
 * Ninety days of a habit at roughly `adherence` (0–1), ending in the state the
 * demo wants on screen today.
 *
 * The recent run is kept unbroken — a habit card's streak flame reads the last
 * few days, and a demo whose every streak is 1 shows nothing — while the misses
 * land in the older history, where they belong: a habit never once missed in
 * three months is not a demo, it's a fantasy. Deterministic, like the rest of
 * the record.
 */
function buildHistory(
  stream: number,
  adherence: number,
  recentStreak: number,
  doneToday: boolean,
): string[] {
  const dates: string[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 1; i--) {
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
 *  markers — so the streak logic's excused/owned distinction is visible in the
 *  demo rather than only in the tests. */
function habitSkips(entries: [number, boolean, string][]): HabitSkip[] {
  return entries.map(([dayIndex, keepStreak, note]) => ({
    date: daysAgo(dayIndex),
    keepStreak,
    note,
    createdAt: atTime(dayIndex, 20, 30),
  }));
}

export const demoHabits: Habit[] = [
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Morning meditation',
    description: '10 minutes of calm',
    icon: 'leaf-outline',
    color: '#7E9B8A',
    category: 'wellness',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: buildHistory(31, 0.88, 12, true),
    skips: habitSkips([
      [4, true, 'Flu'],
      [18, true, 'Travelling'],
      [46, false, 'Slept through it'],
    ]),
    reminderEnabled: true,
    reminderTime: '07:00',
    archived: false,
    createdAt: now,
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
      [4, true, 'Flu'],
      [17, true, 'Rest day'],
      [31, false, 'Ran out of day'],
    ]),
    reminderEnabled: true,
    reminderTime: '06:30',
    archived: false,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Read 20 pages',
    description: 'Feed the mind daily',
    icon: 'book-outline',
    color: '#6B86A8',
    category: 'learning',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: buildHistory(33, 0.81, 8, true),
    reminderEnabled: false,
    archived: false,
    createdAt: now,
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
    createdAt: now,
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
    completedDates: buildHistory(35, 0.64, 3, true),
    skips: habitSkips([[69, false, 'Not in the mood']]),
    reminderEnabled: true,
    reminderTime: '21:00',
    archived: false,
    createdAt: now,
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
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('hab'),
    userId: DEMO_USER_ID,
    name: 'Strength session',
    description: 'Gym — push, pull, legs',
    icon: 'barbell-outline',
    color: '#B5763F',
    category: 'movement',
    // Scheduled days rather than daily, so a habit that is simply *not due*
    // today appears in the demo — the case the Today filters exist for.
    cadence: 'specificDays',
    scheduleDays: [1, 3, 5],
    targetPerPeriod: 1,
    completedDates: buildHistory(37, 0.68, 0, false),
    reminderEnabled: true,
    reminderTime: '17:30',
    archived: false,
    createdAt: now,
    updatedAt: now,
  },
];

// ── Routines ─────────────────────────────────────────────────────────────────

function steps(items: [string, number][]): RoutineStep[] {
  return items.map(([title, dur]) => ({
    id: createId('step'),
    title,
    durationMinutes: dur,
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
 * When each of those runs actually began — the `start_log` from migration 0045.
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
    days: [],
    steps: steps([
      ['Wake up + make bed', 3],
      ['Meditation', 10],
      ['Stretch & movement', 15],
      ['Shower + get ready', 15],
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

// A third routine that exists mainly to be run *instead of* the morning one —
// the rough-day Plan B, and the only way the substitution finding has anything
// to describe.
const resetRoutine: Routine = {
  id: createId('rtn'),
  userId: DEMO_USER_ID,
  name: 'Ten-minute reset',
  type: 'morning',
  // Scheduled for no day of its own: it appears when it stands in for something.
  days: [0],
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

// Four rough mornings where the short routine took over. Recorded as
// substitutions, not skips — the slot was used.
const swapDays = [daysAgo(6), daysAgo(13), daysAgo(24), daysAgo(38)];
morningRoutine.swapLog = swapDays.map((date) => ({
  date,
  withRoutineId: resetRoutine.id,
  at: `${date}T07:20:00.000Z`,
}));
// A day that was replaced — or skipped — was not also completed, or the record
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

// Start times for the two main routines. The morning runs late and spread; the
// wind-down is tighter, which is the kind of contrast the view exists to show.
morningRoutine.startLog = routineStarts(82, morningRoutine.completedDates, '07:00', 55);
eveningRoutine.startLog = routineStarts(83, eveningRoutine.completedDates ?? [], '21:00', 25);

// ── Goals ────────────────────────────────────────────────────────────────────

function milestones(items: [string, boolean][]): Milestone[] {
  return items.map(([title, done]) => ({
    id: createId('ms'),
    title,
    completed: done,
    completedAt: done ? now : null,
  }));
}

export const demoGoals: Goal[] = [
  {
    id: createId('goal'),
    userId: DEMO_USER_ID,
    title: 'Run a half marathon',
    description: 'Train for and complete a 21km race',
    type: 'fitness',
    horizon: 'year',
    status: 'active',
    targetDate: daysFromNow(120),
    milestones: milestones([
      ['Run 5km without stopping', true],
      ['Complete 10km run', true],
      ['Run 15km training run', false],
      ['Sign up for race', false],
      ['Complete half marathon', false],
    ]),
    linkedTaskIds: [],
    linkedHabitIds: [],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('goal'),
    userId: DEMO_USER_ID,
    title: 'Read 24 books this year',
    description: 'Two books a month, diverse genres',
    type: 'learning',
    horizon: 'year',
    status: 'active',
    targetDate: daysFromNow(180),
    milestones: milestones([
      ['Finish 6 books (Q1)', true],
      ['Finish 12 books (Q2)', true],
      ['Finish 18 books (Q3)', false],
      ['Finish 24 books (Q4)', false],
    ]),
    linkedTaskIds: [],
    linkedHabitIds: [],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('goal'),
    userId: DEMO_USER_ID,
    title: 'Launch side project',
    description: 'Ship an MVP of the creative app idea',
    type: 'career',
    horizon: 'quarter',
    status: 'active',
    targetDate: daysFromNow(60),
    milestones: milestones([
      ['Define scope & features', true],
      ['Build core prototype', true],
      ['Design landing page', false],
      ['Get 5 beta testers', false],
      ['Launch publicly', false],
    ]),
    linkedTaskIds: [],
    linkedHabitIds: [],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('goal'),
    userId: DEMO_USER_ID,
    title: 'Establish morning routine',
    description: 'Consistent 6am starts, every weekday',
    type: 'mindset',
    horizon: 'month',
    status: 'active',
    targetDate: daysFromNow(25),
    milestones: milestones([
      ['Wake before 6:30 for 5 days', true],
      ['Complete full routine 10 times', true],
      ['Make it feel automatic', false],
    ]),
    linkedTaskIds: [],
    linkedHabitIds: [],
    createdAt: now,
    updatedAt: now,
  },
];

// ── Wellness check-ins ───────────────────────────────────────────────────────

export const demoWellness: WellnessCheckIn[] = Array.from({ length: 14 }, (_, i) => ({
  id: createId('well'),
  userId: DEMO_USER_ID,
  date: daysAgo(i),
  mood: Math.min(10, Math.max(4, 7 + Math.round((Math.random() - 0.4) * 4))),
  energy: Math.min(10, Math.max(3, 6 + Math.round((Math.random() - 0.4) * 4))),
  focus: Math.min(10, Math.max(3, 7 + Math.round((Math.random() - 0.5) * 4))),
  stress: Math.min(10, Math.max(1, 4 + Math.round((Math.random() - 0.5) * 3))),
  sleepQuality: Math.min(10, Math.max(3, 7 + Math.round((Math.random() - 0.4) * 3))),
  note: i === 0 ? 'Feeling good today. Slept well and had a productive morning.' : undefined,
  createdAt: new Date(Date.now() - i * 86400000).toISOString(),
}));

// ── Morning mindset ──────────────────────────────────────────────────────────

const GRATITUDES = [
  ['Coffee on the stoep', 'A quiet inbox', 'My sister called'],
  ['Rain overnight', 'The dog', 'Finished the hard thing'],
  ['Slept through', 'Sunlight at 6am', 'A kind message'],
  ['Fresh bread', 'A walk with no phone', 'Old friends'],
  ['Health', 'Work that interests me', 'Saturday'],
  ['A tidy desk', 'Cold water', 'Someone made me laugh'],
];

const INTENTIONS = [
  'One thing at a time, properly.',
  'Protect the first two hours.',
  'Be generous with attention today.',
  'Move the big rock before lunch.',
  'Slow is fine. Stopping is not.',
  'Say the true thing kindly.',
];

const AFFIRMATIONS = [
  'I am building a life I love, one day at a time.',
  'Progress matters more than perfection.',
];

/** Two months of completed morning rituals — what History reads, and what the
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

// ── Reflections ──────────────────────────────────────────────────────────────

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
    challenged: 'Energy dipped after lunch — need a better midday routine.',
    learned: 'A short walk after lunch restores focus.',
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  ...demoReflectionHistory,
];

// ── Cycle / period tracking ──────────────────────────────────────────────────

export const demoPeriods: PeriodEntry[] = [
  {
    id: createId('per'),
    userId: DEMO_USER_ID,
    startDate: daysAgo(5),
    endDate: daysAgo(1),
    flow: 'medium',
    symptoms: ['cramps', 'fatigue', 'bloating'],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('per'),
    userId: DEMO_USER_ID,
    startDate: daysAgo(33),
    endDate: daysAgo(28),
    flow: 'medium',
    symptoms: ['cramps', 'headache'],
    createdAt: now,
    updatedAt: now,
  },
  {
    id: createId('per'),
    userId: DEMO_USER_ID,
    startDate: daysAgo(61),
    endDate: daysAgo(57),
    flow: 'light',
    symptoms: ['fatigue'],
    createdAt: now,
    updatedAt: now,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Baseline instrument data
//
// Everything above is "what today looks like". This section is the *record* —
// three months of it — and it exists because half the product is unreadable
// without one: History has nothing to show, the baseline dashboard's coverage
// panel divides by zero, and every finding on Analytics sits below its evidence
// gate (`utils/analytics/gate.ts` wants 20 observations to name a time-of-day
// peak, and 6 per weekday to name a weekday). Ninety days clears all of them.
//
// The numbers are generated, not typed out, but they are **deterministic** —
// see `noise` below. The demo therefore looks the same on every load, which is
// what makes a screenshot, a bug report or a design review about it mean
// anything.
// ─────────────────────────────────────────────────────────────────────────────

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
    ...blank,
    ...values,
    createdAt: recordedAt,
    updatedAt: recordedAt,
  };
}

/** Ninety days of morning, midday and evening check-ins — the research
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
          // day's own mood — the relationship a reader should be able to see.
          energy: clamp10(sleep * 0.7 + mood * 0.3 - 0.3),
          stress: clamp10(stress - 0.4),
          anxiety: answered(1, i) ? clamp10(stress - 0.9 + noise(4, i)) : null,
          motivation: clamp10(mood * 0.6 + 2.6 + noise(5, i) * 0.8),
          sleepQuality: clamp10(sleep),
          restedness: clamp10(sleep - 0.4 + noise(6, i) * 0.6),
          connection: answered(2, i) ? clamp10(6.2 + noise(7, i) * 1.5) : null,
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

// ── Quick mood check-ins ─────────────────────────────────────────────────────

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
      // in three — which is also what makes the buckets differ in size.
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

// ── Day context (what explains an outlier) ───────────────────────────────────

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
  context(4, 'illness', 'Flu — slept most of the day'),
  context(17, 'travel', 'Red-eye to Cape Town'),
  context(18, 'travel', 'Conference, back-to-back sessions'),
  context(19, 'travel', 'Flight home, landed late'),
  context(31, 'deadline', 'Proposal due — worked past midnight'),
  context(46, 'social', 'Wedding'),
  context(55, 'good_event', 'Offer accepted on the flat'),
  context(69, 'conflict', 'Difficult conversation at work'),
  context(83, 'holiday', 'Long weekend away'),
];

// ── Ritual skips (missingness, recorded) ─────────────────────────────────────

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

// ── Events on the plan ───────────────────────────────────────────────────────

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
