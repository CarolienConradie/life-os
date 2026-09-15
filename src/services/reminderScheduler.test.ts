import { DEFAULT_REMINDER_PREFS } from '@/constants/reminders';
import type { Habit } from '@/types';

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

import { reminderScheduler } from './reminderScheduler';

const habit = (id: string, reminderEnabled = true) =>
  ({
    id,
    name: id,
    archived: false,
    cadence: 'daily',
    targetPerPeriod: 1,
    reminderEnabled,
    reminderTime: '07:30',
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

  expect(mockScheduled.has('habit-h7')).toBe(false);
  expect(mockScheduled.size).toBe(7);
});

it('schedules nothing where local notifications do not exist (the web app)', async () => {
  mockSupported = false;
  await reminderScheduler.sync(snapshot([habit('a')]));
  expect(mockScheduled.size).toBe(0);
});
