import type {
  CoreValue,
  Goal,
  Habit,
  Milestone,
  MorningEntry,
  PeriodEntry,
  Reflection,
  Routine,
  RoutineStep,
  Task,
  UserProfile,
  WellnessCheckIn,
} from '@/types';

import { createId } from './id';

const DEMO_USER_ID = 'demo-user-000';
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
];

// ── Habits ────────────────────────────────────────────────────────────────────

function buildStreak(days: number, skipDays: number[] = []): string[] {
  const dates: string[] = [];
  for (let i = days; i >= 0; i--) {
    if (!skipDays.includes(i)) {
      dates.push(daysAgo(i));
    }
  }
  return dates;
}

/**
 * History for a multi-completion habit: `perDay` completions on each of the last
 * `days` days, then `todayCount` completions so far today (a partial ring).
 */
function buildMultiStreak(days: number, perDay: number, todayCount: number): string[] {
  const dates: string[] = [];
  for (let i = days; i >= 1; i--) {
    for (let n = 0; n < perDay; n++) dates.push(daysAgo(i));
  }
  for (let n = 0; n < todayCount; n++) dates.push(daysAgo(0));
  return dates;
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
    completedDates: buildStreak(12, [5]),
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
    completedDates: buildStreak(8, [2, 6]),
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
    completedDates: buildStreak(15, [3, 9]),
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
    completedDates: buildMultiStreak(10, 8, 3),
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
    completedDates: buildStreak(6, [1]),
    reminderEnabled: true,
    reminderTime: '21:00',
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
    active: true,
    createdAt: now,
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
    active: true,
    createdAt: now,
    updatedAt: now,
  },
];

// Mark some morning steps as done today
const morningRoutine = demoRoutines[0]!;
morningRoutine.completedStepIds = morningRoutine.steps.slice(0, 3).map((s) => s.id);
morningRoutine.lastCompletedOn = today;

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
];

// ── Reflections ──────────────────────────────────────────────────────────────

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
