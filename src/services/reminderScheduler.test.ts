import { DEFAULT_REMINDER_PREFS } from '@/constants/reminders';
import type { Habit, Routine, Task } from '@/types';
import { reminderLink } from '@/utils/reminderLink';

/**
 * Reminder reconciliation: cancel everything, then schedule the desired set.
 * Correct run by run — the risk is two runs interleaving.
 */

const mockScheduled = new Map<string, string>();
let mockSupported = true;
const tick = () => new Promise((r) => setTimeout(r, 2));
jest.mock('./notifications', () => ({
  notifications: {
    isSupported: () => mockSupported,
    configure: jest.fn(),
    getPermissionStatus: jest.fn(async () => 'granted'),
    ensureAndroidChannel: jest.fn(async () => {}),
    cancelAll: jest.fn(async () => {
      await tick();
      mockScheduled.clear();
    }),
    scheduleDaily: jest.fn(async (id: string) => {
      await tick(); // a native bridge call takes a moment
      mockScheduled.set(id, 'daily');
    }),
    scheduleWeekly: jest.fn(async (id: string) => {
      await tick();
      mockScheduled.set(id, 'weekly');
    }),
    scheduleAt: jest.fn(async (id: string) => {
      await tick();
      mockScheduled.set(id, 'at');
    }),
  },
}));

import {
  dailyMessagePlan,
  HABIT_REMINDER_CAP,
  habitReminderPlan,
  pushPlan,
  reminderPlan,
  reminderScheduler,
  type ReminderSnapshot,
  routineReminderPlan,
  taskDigestPlan,
  taskReminderPlan,
} from './reminderScheduler';

const habit = (id: string, reminderEnabled = true, over: Partial<Habit> = {}) =>
  ({
    id,
    name: id,
    archived: false,
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled,
    reminderTime: '07:30',
    createdAt: '2026-01-01T08:00:00.000Z',
    ...over,
  }) as unknown as Habit;

const snapshot = (habits: Habit[]) => ({
  prefs: {
    ...DEFAULT_REMINDER_PREFS,
    enabled: true,
    habits: true,
    routines: false,
    tasks: false,
    checkin: false,
    reflection: false,
  },
  habits,
  routines: [],
  tasks: [],
  checkIns: [],
  reflections: [],
});

beforeEach(() => {
  mockScheduled.clear();
  mockSupported = true;
});

it('scheduling the same set twice leaves the same set', async () => {
  const habits = [habit('a'), habit('b'), habit('c')];
  await reminderScheduler.sync(snapshot(habits));
  const first = [...mockScheduled.keys()].sort();
  await reminderScheduler.sync(snapshot(habits));
  expect([...mockScheduled.keys()].sort()).toEqual(first);
});

it('turning a reminder off while a sync is running leaves it off', async () => {
  const on = Array.from({ length: 8 }, (_, i) => habit(`h${i}`));
  const off = on.map((h) => (h.id === 'h7' ? habit('h7', false) : h));

  const first = reminderScheduler.sync(snapshot(on)); // eight schedules to get through
  await tick();
  await tick();
  const second = reminderScheduler.sync(snapshot(off)); // the user switched h7 off
  await Promise.all([first, second]);

  const ids = [...mockScheduled.keys()];
  expect(ids.some((id) => id.startsWith('habit-h7-'))).toBe(false);
  expect(ids.some((id) => id.startsWith('habit-h6-'))).toBe(true);
});

it('schedules nothing where local notifications do not exist (the web app)', async () => {
  mockSupported = false;
  await reminderScheduler.sync(snapshot([habit('a')]));
  expect(mockScheduled.size).toBe(0);
});

describe('which habit reminders fire, and when', () => {
  // Tuesday 13 October 2026, 06:00 local.
  const NOW = new Date(2026, 9, 13, 6, 0);
  const plan = (habits: Habit[], now = NOW) => habitReminderPlan(habits, now);
  // Ids end with the date they fire on.
  const dates = (habits: Habit[], now = NOW) => plan(habits, now).map((r) => r.id.slice(-10));

  it('fires only on the days a habit is scheduled', () => {
    const mwf = habit('mwf', true, { cadence: 'specificDays', scheduleDays: [1, 3, 5] });
    // Wed 14, Fri 16, Mon 19 — not Tuesday, Thursday or the weekend.
    expect(dates([mwf])).toEqual(['2026-10-14', '2026-10-16', '2026-10-19']);
  });

  it('fires every day for a daily habit, a week ahead', () => {
    expect(plan([habit('d')])).toHaveLength(7);
  });

  it('leaves out today once the habit is done, and keeps tomorrow', () => {
    const done = habit('d', true, { completedDates: ['2026-10-13'] });
    const ids = plan([done]).map((r) => r.id);
    expect(ids).not.toContain('habit-d-2026-10-13');
    expect(ids).toContain('habit-d-2026-10-14');
  });

  it('leaves out a day a skip has been recorded for', () => {
    const skipped = habit('d', true, {
      skips: [{ date: '2026-10-13', keepStreak: true, createdAt: '2026-10-13T05:00:00.000Z' }],
    });
    expect(plan([skipped]).map((r) => r.id)).not.toContain('habit-d-2026-10-13');
  });

  it('leaves out a time already past today', () => {
    const late = new Date(2026, 9, 13, 8, 0);
    expect(plan([habit('d')], late)[0]!.id).toBe('habit-d-2026-10-14');
  });

  it('fires a weekly habit on its weekday, and not once its week is met', () => {
    const weekly = habit('w', true, {
      cadence: 'weekly',
      targetPerPeriod: 3,
      reminderWeekday: 4, // Thursday
      completedDates: ['2026-10-12', '2026-10-13'],
    });
    const [thursday] = plan([weekly]);
    expect(thursday!.id).toBe('habit-w-2026-10-15');
    expect(thursday!.body).toBe('1 more this week.');
    const met = { ...weekly, completedDates: [...weekly.completedDates, '2026-10-13'] };
    expect(plan([met])).toHaveLength(0);
  });

  it('says how far along a multi-count day is', () => {
    const water = habit('w', true, {
      targetPerPeriod: 8,
      unit: 'glasses',
      completedDates: ['2026-10-13', '2026-10-13', '2026-10-13'],
    });
    expect(plan([water])[0]!.body).toBe('3 of 8 glasses so far.');
  });

  it('reminds a per-month habit only near the end of a month still short', () => {
    const twice = habit('m', true, { cadence: 'perMonth', targetPerPeriod: 2 });
    // Mid-month, two still needed and 19 days left: nothing yet.
    expect(plan([twice])).toEqual([]);
    // From the 28th, four days left for two: each day until it is met.
    const late = new Date(2026, 9, 27, 6, 0);
    const planned = plan([twice], late);
    expect(planned.map((r) => r.id.slice(-10))).toEqual([
      '2026-10-28',
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
    ]);
    expect(planned[0]!.body).toBe('2 more this month, 4 days left.');
    const met = { ...twice, completedDates: ['2026-10-03', '2026-10-20'] };
    expect(plan([met], late)).toEqual([]);
  });

  it('does not remind a paused habit, weekly ones included', () => {
    const away = { from: '2026-10-13', until: '2026-10-20', createdAt: '2026-10-12T08:00:00.000Z' };
    // Paused for the whole week ahead: nothing to remind.
    expect(plan([habit('d', true, { pauses: [away] })])).toEqual([]);
    const weekly = habit('w', true, { cadence: 'weekly', reminderWeekday: 4, pauses: [away] });
    expect(plan([weekly])).toEqual([]);
  });

  it('never fires a loose time of day, an archived habit, a switched-off one or a quit one', () => {
    expect(
      plan([
        habit('a', true, { reminderTime: 'morning' }),
        habit('b', true, { archived: true }),
        habit('c', false),
        habit('q', true, { kind: 'quit' }),
      ]),
    ).toEqual([]);
  });

  it('keeps the nearest reminders when there are more than the platform holds', () => {
    const many = Array.from({ length: 10 }, (_, i) => habit(`h${i}`));
    const planned = plan(many);
    expect(planned).toHaveLength(HABIT_REMINDER_CAP);
    const times = planned.map((r) => r.when.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});

describe('the push plan: the same reminders, as instants', () => {
  // Tuesday 13 October 2026, 06:00 local.
  const NOW = new Date(2026, 9, 13, 6, 0);
  const prefs = (over: Partial<typeof DEFAULT_REMINDER_PREFS> = {}) => ({
    ...DEFAULT_REMINDER_PREFS,
    enabled: true,
    habits: true,
    routines: false,
    tasks: false,
    checkin: true,
    reflection: false,
    adaptive: false,
    daily: false,
    checkinTime: '20:00',
    ...over,
  });
  const snap = (over: Partial<ReturnType<typeof snapshot>> = {}, p = prefs()) => ({
    ...snapshot([]),
    prefs: p,
    ...over,
  });

  it('turns a daily nudge into one per day for a week, dated in its id', () => {
    const plan = pushPlan(snap(), NOW);
    expect(plan.map((r) => r.id)).toEqual([
      'checkin-2026-10-13',
      'checkin-2026-10-14',
      'checkin-2026-10-15',
      'checkin-2026-10-16',
      'checkin-2026-10-17',
      'checkin-2026-10-18',
      'checkin-2026-10-19',
    ]);
    expect(new Date(plan[0]!.fire_at)).toEqual(new Date(2026, 9, 13, 20, 0));
  });

  it('leaves out today’s check-in once it is made', () => {
    const done = snap({
      checkIns: [{ date: '2026-10-13', timestamp: NOW.toISOString() }] as never,
    });
    expect(pushPlan(done, NOW)[0]!.id).toBe('checkin-2026-10-14');
  });

  it('carries the habit reminders the phone would schedule, by the same ids', () => {
    const plan = pushPlan(snap({ habits: [habit('walk')] }, prefs({ checkin: false })), NOW);
    expect(plan.map((r) => r.id)).toEqual(habitReminderPlan([habit('walk')], NOW).map((r) => r.id));
  });

  it('is empty when reminders are off, so uploading it clears the server’s', () => {
    expect(pushPlan(snap({ habits: [habit('walk')] }, prefs({ enabled: false })), NOW)).toEqual([]);
  });

  it('carries the day’s count for the icon only when the badge is on', () => {
    const walk = habit('walk');
    const withBadge = pushPlan(
      snap({ habits: [walk] }, prefs({ checkin: false, badge: true })),
      NOW,
    );
    // The walk is due every day and not yet done: one still to do on each.
    expect(withBadge.every((r) => r.badge === 1)).toBe(true);
    const without = pushPlan(snap({ habits: [walk] }, prefs({ checkin: false })), NOW);
    expect(without.some((r) => 'badge' in r)).toBe(false);
  });

  it('is in time order, and holds nothing past the week', () => {
    const plan = pushPlan(snap({ habits: [habit('walk')] }), NOW);
    const times = plan.map((r) => r.fire_at);
    expect(times).toEqual([...times].sort());
    expect(new Date(times[times.length - 1]!).getTime()).toBeLessThanOrEqual(
      NOW.getTime() + 7 * 86_400_000,
    );
  });
});

describe('reminders keep to a habit’s life', () => {
  const NOW = new Date(2026, 9, 13, 6, 0);
  it('does not remind before a start still ahead, or after a challenge ends', () => {
    const later = habit('later', true, { startDate: '2026-10-16' });
    expect(habitReminderPlan([later], NOW).map((r) => r.id.slice(-10))).toEqual([
      '2026-10-16',
      '2026-10-17',
      '2026-10-18',
      '2026-10-19',
    ]);
    const ending = habit('ending', true, { endDate: '2026-10-14' });
    expect(habitReminderPlan([ending], NOW).map((r) => r.id.slice(-10))).toEqual([
      '2026-10-13',
      '2026-10-14',
    ]);
  });
});

describe('which routine reminders fire, and when', () => {
  // Tuesday 13 October 2026, 06:00 local.
  const NOW = new Date(2026, 9, 13, 6, 0);
  const TODAY = '2026-10-13';
  const routine = (id: string, over: Partial<Routine> = {}): Routine =>
    ({
      id,
      userId: 'local',
      name: `Routine ${id}`,
      type: 'morning',
      days: [],
      steps: [
        { id: 's1', title: 'Wake', durationMinutes: 5 },
        { id: 's2', title: 'Stretch', durationMinutes: 15 },
      ],
      completedStepIds: [],
      lastCompletedOn: TODAY,
      active: true,
      createdAt: '2026-01-01T06:00:00.000Z',
      updatedAt: '2026-01-01T06:00:00.000Z',
      ...over,
    }) as Routine;
  const dates = (routines: Routine[]) =>
    routineReminderPlan(routines, NOW).map((r) => r.id.slice(-10));

  it('fires only on the routine’s own days — a weekday routine is quiet at the weekend', () => {
    expect(dates([routine('r', { days: [1, 2, 3, 4, 5] })])).toEqual([
      '2026-10-13',
      '2026-10-14',
      '2026-10-15',
      '2026-10-16',
      '2026-10-19',
    ]);
  });

  it('fires at the time the day plans the routine for, for every built-in type', () => {
    const at = (type: string) =>
      routineReminderPlan([routine('r', { type })], NOW)[0]!
        .when.toTimeString()
        .slice(0, 5);
    // The same table Up next, Plan and every recorded start read
    // (`routinePlannedTime`) — reminders used to keep a second one, so an
    // evening routine was nudged at 18:30 and measured against 20:00.
    expect(at('morning')).toBe('07:00');
    expect(at('workday')).toBe('09:00');
    expect(at('evening')).toBe('20:00');
    expect(at('weekend')).toBe('10:00');
    const timed = routine('t', { steps: [{ id: 'a', title: 'a', timeBlock: '06:40' }] });
    expect(routineReminderPlan([timed], NOW)[0]!.when).toEqual(new Date(2026, 9, 13, 6, 40));
  });

  it('leaves today out once the routine is started, skipped, swapped or finished', () => {
    const started = routine('a', { completedStepIds: ['s1'] });
    const skipped = routine('b', { skippedOn: TODAY, skippedDates: [TODAY] });
    const swapped = routine('c', {
      swapLog: [{ date: TODAY, withRoutineId: 'plan-b', at: NOW.toISOString() }],
    });
    const finished = routine('d', { completedStepIds: ['s1', 's2'] });
    const planB = routine('plan-b', { days: [0] });
    for (const r of [started, skipped, swapped, finished]) {
      const own = routineReminderPlan([r, planB], NOW).filter((x) =>
        x.id.startsWith(`routine-${r.id}-`),
      );
      expect(own[0]!.id.slice(-10)).toBe('2026-10-14');
    }
  });

  it('has nothing to fire at for a routine with no planned time, and invents none', () => {
    expect(routineReminderPlan([routine('c', { type: 'b3f1a2c4-custom' })], NOW)).toEqual([]);
  });

  it('opens the routine’s player when tapped, not Today', () => {
    const [first] = routineReminderPlan([routine('r-1')], NOW);
    expect(reminderLink(first!.url!)).toEqual({ kind: 'routine', routineId: 'r-1' });
  });

  it('names the short ways through: essentials and Plan B', () => {
    const reset = routine('reset', { name: 'Ten-minute reset' });
    const morning = routine('m', {
      backupRoutineId: 'reset',
      steps: [
        { id: 's1', title: 'Wake', durationMinutes: 5, essential: true },
        { id: 's2', title: 'Stretch', durationMinutes: 15 },
      ],
    });
    expect(routineReminderPlan([morning, reset], NOW)[0]!.body).toBe(
      '2 steps, about 20 min. Short on time? Essentials take 5 min, or Ten-minute reset.',
    );
    expect(routineReminderPlan([routine('plain')], NOW)[0]!.body).toBe('2 steps, about 20 min.');
  });

  it('reaches the push plan with its link', () => {
    const plan = pushPlan(
      {
        ...snapshot([]),
        prefs: {
          ...DEFAULT_REMINDER_PREFS,
          enabled: true,
          daily: false,
          routines: true,
          checkin: false,
        },
        routines: [routine('r')],
      },
      NOW,
    );
    expect(plan.map((r) => r.id)).toContain('routine-r-2026-10-13');
    expect(plan.find((r) => r.id === 'routine-r-2026-10-13')!.url).toBe('/?routine=r');
  });

  it('keeps the phone within the 64 notifications it holds', async () => {
    const many = Array.from({ length: 12 }, (_, i) => routine(`r${i}`));
    await reminderScheduler.sync({
      ...snapshot([]),
      prefs: { ...DEFAULT_REMINDER_PREFS, enabled: true, daily: false, routines: true },
      routines: many,
    });
    expect(mockScheduled.size).toBeLessThanOrEqual(64);
    expect(mockScheduled.size).toBeGreaterThan(40);
  });
});

describe('which task reminders fire, and when', () => {
  // Monday 19 October 2026, 06:00 local. Every function here takes `now`.
  const NOW = new Date(2026, 9, 19, 6, 0);
  const at = (h: number, m = 0) => new Date(2026, 9, 19, h, m).toISOString();
  const task = (over: Partial<Task> = {}) =>
    ({
      id: 'pills',
      title: 'Take pills',
      category: 'health',
      priority: 'none',
      recurrence: 'daily',
      dueDate: '2026-10-19',
      dueTime: '21:00',
      reminderEnabled: true,
      completed: false,
      completedAt: null,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-10-01T08:00:00.000Z',
      ...over,
    }) as Task;
  const ids = (tasks: Task[]) => taskReminderPlan(tasks, NOW).map((r) => r.id);

  it('fires every occurrence of the week, the date in each id', () => {
    // The id was `task-pills` for every occurrence, and the server sends an id
    // only once: after tonight's, tomorrow's was dropped.
    expect(ids([task()])).toEqual([
      'task-pills-2026-10-19',
      'task-pills-2026-10-20',
      'task-pills-2026-10-21',
      'task-pills-2026-10-22',
      'task-pills-2026-10-23',
      'task-pills-2026-10-24',
      'task-pills-2026-10-25',
    ]);
    expect(taskReminderPlan([task()], NOW)[0]!.when).toEqual(new Date(2026, 9, 19, 21, 0));
  });

  it('leaves out today once it is done, and a day decided ahead', () => {
    const done = task({
      dueDate: '2026-10-20',
      completionLog: [
        { date: '2026-10-19', status: 'completed', completedAt: at(7) },
        { date: '2026-10-22', status: 'skipped', completedAt: at(7) },
      ],
    });
    expect(ids([done])).toEqual([
      'task-pills-2026-10-20',
      'task-pills-2026-10-21',
      'task-pills-2026-10-23',
      'task-pills-2026-10-24',
      'task-pills-2026-10-25',
    ]);
  });

  it('fires an occurrence moved to another time at that time, by its own name', () => {
    const moved = task({
      overrides: { '2026-10-20': { dueTime: '08:30', title: 'Pills, early' } },
    });
    const tuesday = taskReminderPlan([moved], NOW).find((r) => r.id.endsWith('2026-10-20'))!;
    expect(tuesday.when).toEqual(new Date(2026, 9, 20, 8, 30));
    expect(tuesday.title).toBe('Pills, early');
  });

  it('fires a one-off once, on its day, and opens the task when tapped', () => {
    const once = task({ id: 'call', recurrence: 'none', dueDate: '2026-10-21', dueTime: '09:00' });
    const plan = taskReminderPlan([once], NOW);
    expect(plan.map((r) => r.id)).toEqual(['task-call-2026-10-21']);
    expect(reminderLink(plan[0]!.url!)).toEqual({ kind: 'task', taskId: 'call' });
  });

  it('fires a part of the day at its start', () => {
    // It used to never fire (0068): "Morning" had no moment to fire at.
    const planned = taskReminderPlan([task({ recurrence: 'none', dueTime: 'morning' })], NOW);
    expect(planned.map((r) => r.when)).toEqual([new Date(2026, 9, 19, 8, 0)]);
    expect(
      taskReminderPlan([task({ recurrence: 'none', dueTime: 'evening' })], NOW)[0]!.when,
    ).toEqual(new Date(2026, 9, 19, 18, 0));
  });

  it('never fires a past time, a finished task or one with it off', () => {
    expect(ids([task({ recurrence: 'none', dueTime: '05:00' })])).toEqual([]);
    expect(ids([task({ recurrence: 'none', completed: true, completedAt: at(5) })])).toEqual([]);
    expect(ids([task({ reminderEnabled: false })])).toEqual([]);
  });

  it('names what is due in the daily summary, from earlier first', () => {
    const tasks = [
      task({ id: 'a', title: 'Review project proposal', recurrence: 'none', dueTime: '09:00' }),
      task({
        id: 'b',
        title: 'Water the plants',
        recurrence: 'weekly',
        dueDate: '2026-10-14',
        dueTime: undefined,
      }),
      task({ id: 'c', title: 'Read chapter 5', recurrence: 'none', dueTime: undefined }),
    ];
    const [today] = taskDigestPlan(tasks, '08:00', NOW);
    expect(today).toMatchObject({ id: 'tasks-2026-10-19', title: 'Today’s tasks' });
    expect(today!.body).toBe(
      '3 tasks, 1 from earlier: Water the plants, Review project proposal and 1 more.',
    );
    expect(today!.when).toEqual(new Date(2026, 9, 19, 8, 0));
  });

  it('keeps the summary quiet on a day with nothing due, and once today is done', () => {
    const doneToday = task({
      recurrence: 'none',
      dueTime: undefined,
      completed: true,
      completedAt: at(5),
    });
    expect(taskDigestPlan([doneToday], '08:00', NOW)).toEqual([]);
    const weekly = task({ recurrence: 'weekly', dueDate: '2026-10-21' });
    expect(taskDigestPlan([weekly], '08:00', NOW).map((r) => r.id)).toEqual(['tasks-2026-10-21']);
  });

  it('keeps the summary and a task’s own reminders on separate switches', () => {
    const prefs = {
      ...DEFAULT_REMINDER_PREFS,
      enabled: true,
      daily: false,
      habits: false,
      routines: false,
      checkin: false,
      reflection: false,
    };
    const snap = (p: typeof prefs) => ({ ...snapshot([]), prefs: p, tasks: [task()] });
    const kinds = (p: typeof prefs) =>
      [...new Set(reminderPlan(snap(p), NOW).map((i) => i.id.split('-')[0]))].sort();
    expect(kinds({ ...prefs, tasks: false })).toEqual(['task']);
    expect(kinds({ ...prefs, taskReminders: false })).toEqual(['tasks']);
    expect(kinds(prefs)).toEqual(['task', 'tasks']);
  });

  it('reaches the push plan with the same ids, so each occurrence is sent once', () => {
    const plan = pushPlan(
      {
        ...snapshot([]),
        prefs: {
          ...DEFAULT_REMINDER_PREFS,
          enabled: true,
          habits: false,
          routines: false,
          checkin: false,
          reflection: false,
          tasks: false,
        },
        tasks: [task()],
      },
      NOW,
    );
    expect(plan.map((r) => r.id)).toEqual(ids([task()]));
    expect(plan[0]!.url).toBe('/?task=pills');
  });
});

describe('more reminders on a task (0068)', () => {
  // Monday 19 October 2026, 06:00 local.
  const NOW = new Date(2026, 9, 19, 6, 0);
  const task = (over: Partial<Task> = {}) =>
    ({
      id: 'dentist',
      title: 'Dentist',
      category: 'health',
      priority: 'none',
      recurrence: 'none',
      dueDate: '2026-10-21',
      dueTime: '10:00',
      reminderEnabled: true,
      completed: false,
      completedAt: null,
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-10-01T08:00:00.000Z',
      ...over,
    }) as Task;

  it('fires each of them: at the time, a lead time, the day before', () => {
    const planned = taskReminderPlan(
      [
        task({
          reminders: [
            { kind: 'before', minutes: 0 },
            { kind: 'before', minutes: 30 },
            { kind: 'dayBefore', at: '18:00' },
          ],
        }),
      ],
      NOW,
    );
    expect(planned.map((r) => [r.id, r.when, r.body])).toEqual([
      ['task-dentist-2026-10-21-eve', new Date(2026, 9, 20, 18, 0), 'Tomorrow at 10:00 AM.'],
      ['task-dentist-2026-10-21-m30', new Date(2026, 9, 21, 9, 30), 'In 30 min.'],
      ['task-dentist-2026-10-21', new Date(2026, 9, 21, 10, 0), 'When you’re ready.'],
    ]);
  });

  it('fires the day before even with no time of day', () => {
    const planned = taskReminderPlan(
      [task({ dueTime: undefined, reminders: [{ kind: 'dayBefore', at: '19:30' }] })],
      NOW,
    );
    expect(planned.map((r) => r.when)).toEqual([new Date(2026, 9, 20, 19, 30)]);
  });

  it('fires a snooze once, if it’s still to come and the task isn’t done', () => {
    const snoozed = (over: Partial<Task> = {}) =>
      task({
        reminders: [
          { kind: 'once', at: new Date(2026, 9, 19, 7, 0).toISOString() },
          { kind: 'once', at: new Date(2026, 9, 19, 5, 0).toISOString() },
        ],
        reminderEnabled: false,
        ...over,
      });
    expect(taskReminderPlan([snoozed()], NOW).map((r) => [r.when, r.body])).toEqual([
      [new Date(2026, 9, 19, 7, 0), 'You asked to be reminded.'],
    ]);
    expect(taskReminderPlan([snoozed({ completed: true })], NOW)).toEqual([]);
  });

  it('reads a task from before lists as at the time', () => {
    expect(taskReminderPlan([task()], NOW).map((r) => r.id)).toEqual(['task-dentist-2026-10-21']);
    expect(taskReminderPlan([task({ reminderEnabled: false })], NOW)).toEqual([]);
  });
});

describe('one message a day', () => {
  // Tuesday 13 October 2026, 05:00 local.
  const NOW = new Date(2026, 9, 13, 5, 0);
  const TODAY = '2026-10-13';
  const task = (over: Partial<Task> = {}) =>
    ({
      id: 'plants',
      title: 'Water the plants',
      completed: false,
      recurrence: 'none',
      priority: 'medium',
      dueDate: TODAY,
      createdAt: '2026-01-01T06:00:00.000Z',
      ...over,
    }) as unknown as Task;
  const routine = (over: Partial<Routine> = {}) =>
    ({
      id: 'wind',
      userId: 'local',
      name: 'Wind-down',
      type: 'evening',
      days: [],
      startTime: '21:00',
      steps: [{ id: 's1', title: 'Read', durationMinutes: 20 }],
      completedStepIds: [],
      lastCompletedOn: TODAY,
      active: true,
      createdAt: '2026-01-01T06:00:00.000Z',
      updatedAt: '2026-01-01T06:00:00.000Z',
      ...over,
    }) as Routine;
  const snap = (over: Partial<ReminderSnapshot> = {}): ReminderSnapshot => ({
    ...snapshot([]),
    prefs: { ...DEFAULT_REMINDER_PREFS, enabled: true },
    ...over,
  });

  it('is all that arrives: no separate routine, check-in or reflection', () => {
    const plan = pushPlan(snap({ tasks: [task()], routines: [routine()] }), NOW);
    expect(plan.map((r) => r.id)).toEqual(
      [13, 14, 15, 16, 17, 18, 19].map((day) => `today-2026-10-${day}`),
    );
    expect(new Date(plan[0]!.fire_at)).toEqual(new Date(2026, 9, 13, 8, 0));
  });

  it('says what is due, then the routines and when they start', () => {
    const [first] = dailyMessagePlan(snap({ tasks: [task()], routines: [routine()] }), NOW);
    expect(first).toMatchObject({
      title: 'Today',
      body: '1 task: Water the plants. Routine: Wind-down 9:00 PM.',
    });
  });

  it('sends nothing on a day with nothing to say', () => {
    expect(dailyMessagePlan(snap(), NOW)).toEqual([]);
    const plan = dailyMessagePlan(snap({ tasks: [task()] }), NOW);
    expect(plan.map((r) => r.id)).toEqual(['today-2026-10-13']);
  });

  it('leaves out a routine already under way today, and one whose reminder is off', () => {
    const started = routine({ completedStepIds: ['s1'] });
    const plan = dailyMessagePlan(snap({ routines: [started] }), NOW);
    expect(plan[0]?.id).toBe('today-2026-10-14');
    const off = routine({ reminder: { enabled: false, leadMinutes: 0 } });
    expect(dailyMessagePlan(snap({ routines: [off] }), NOW)).toEqual([]);
  });

  it('keeps the reminders set by hand on a task or a habit, at their own time', () => {
    const plan = pushPlan(
      snap({
        habits: [habit('walk')],
        tasks: [task({ dueTime: '15:00', reminderEnabled: true })],
      }),
      NOW,
    );
    const today = plan.filter((r) => r.id.includes(TODAY)).map((r) => r.id);
    expect(today).toEqual(['habit-walk-2026-10-13', 'today-2026-10-13', 'task-plants-2026-10-13']);
  });

  it('leaves out the part switched off', () => {
    const prefs = { ...DEFAULT_REMINDER_PREFS, enabled: true, tasks: false };
    const [first] = dailyMessagePlan(snap({ prefs, tasks: [task()], routines: [routine()] }), NOW);
    expect(first!.body).toBe('Routine: Wind-down 9:00 PM.');
  });
});
