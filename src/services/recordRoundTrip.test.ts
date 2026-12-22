import type { Habit, Routine, Task } from '@/types';

/**
 * A record created whole comes back whole.
 *
 * A create names its columns by hand, apart from the update and the mapper, and
 * it is also how an undone delete and a stranded record reach the server. A
 * field left out of it is lost the next time the row is loaded: habit notes
 * were. `Required` makes a new field a type error here until it is covered.
 */

let mockInserted: Record<string, unknown> = {};
jest.mock('./supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: () => ({
      insert: (row: Record<string, unknown>) => {
        mockInserted = row;
        return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
      },
    }),
  },
}));

import { habitsService } from './habitsService';
import { routinesService } from './routinesService';
import { tasksService } from './tasksService';

const ID = '22222222-2222-4222-8222-222222222222';
const DAY = '2026-12-20';
const AT = '2026-12-20T08:00:00.000Z';
const via = { routineId: ID, stepId: 's1' };

const task: Required<Task> = {
  id: ID,
  userId: ID,
  title: 'Pay rent',
  description: 'by transfer',
  category: 'finance',
  priority: 'high',
  recurrence: 'monthly',
  dueDate: DAY,
  dueTime: '09:30',
  reminderEnabled: true,
  reminders: [{ kind: 'before', minutes: 30 }],
  recurrenceDays: [1, 3],
  recurrenceAnchorDay: 31,
  recurrenceRule: { freq: 'month', every: 1, monthDay: 31, start: DAY },
  completed: true,
  completedAt: AT,
  completionLog: [{ date: DAY, status: 'completed', completedAt: AT }],
  overrides: { [DAY]: { title: 'Pay rent early' } },
  tags: ['home'],
  estimateMinutes: 15,
  steps: [{ id: 's1', title: 'find the reference' }],
  section: 'Bills',
  moves: [{ field: 'due', from: '2026-12-18', to: DAY, at: AT }],
  plannedOn: DAY,
  someday: true,
  sortIndex: 4,
  createdAt: AT,
  updatedAt: AT,
};

const habit: Required<Habit> = {
  id: ID,
  userId: ID,
  name: 'Fewer coffees',
  description: 'two at most',
  icon: 'cafe',
  color: '#5C7768',
  category: 'health',
  cadence: 'specificDays',
  targetPerPeriod: 2,
  unit: 'cups',
  completedDates: [DAY],
  skips: [{ date: DAY, keepStreak: true, createdAt: AT }],
  completionLog: [{ date: DAY, at: AT, via }],
  measure: { kind: 'minutes', target: 20, unit: 'min' },
  amountLog: [{ date: DAY, value: 10, at: AT, via }],
  sortIndex: 2,
  pauses: [{ from: DAY, until: null, createdAt: AT }],
  scheduleLog: [{ from: DAY, cadence: 'daily', targetPerPeriod: 1 }],
  kind: 'quit',
  allowance: 2,
  slipLog: [{ date: DAY, at: AT }],
  timerStartedAt: AT,
  notes: { [DAY]: 'slept badly' },
  startDate: DAY,
  endDate: '2026-12-31',
  scheduleDays: [1, 2],
  intervalDays: 3,
  intervalStartDate: DAY,
  monthDay: 5,
  nthWeek: 2,
  nthWeekday: 4,
  reminderEnabled: true,
  reminderTime: '07:00',
  reminderWeekday: 1,
  archived: true,
  createdAt: AT,
  updatedAt: AT,
};

const routine: Required<Routine> = {
  id: ID,
  userId: ID,
  name: 'Morning',
  type: 'morning',
  days: [1, 2],
  steps: [{ id: 's1', title: 'Stretch', durationMinutes: 5, essential: true }],
  completedStepIds: ['s1'],
  skippedStepIds: ['s2'],
  lastCompletedOn: DAY,
  skippedOn: DAY,
  skippedDates: [DAY],
  completedDates: [DAY],
  stepLog: [{ date: DAY, stepId: 's1', status: 'completed', at: AT }],
  startedAt: AT,
  startLog: [{ date: DAY, at: AT, plannedTime: '07:00' }],
  swapLog: [{ date: DAY, withRoutineId: ID, at: AT }],
  backupRoutineId: ID,
  durationMinutes: 25,
  startTime: '07:00',
  doneBy: '08:00',
  onDemand: true,
  reminder: { enabled: true, leadMinutes: 10, followUpMinutes: 20 },
  skipLog: [{ date: DAY, reason: 'ill', note: 'flu' }],
  active: true,
  createdAt: AT,
  updatedAt: AT,
};

it('a task', async () => {
  expect(await tasksService.create(task)).toEqual(task);
  expect(mockInserted).toHaveProperty('user_id', ID);
});

it('a habit', async () => {
  expect(await habitsService.create(habit)).toEqual(habit);
});

it('a routine', async () => {
  expect(await routinesService.create(routine)).toEqual(routine);
});
