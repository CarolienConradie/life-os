/**
 * A timestamp's day is the day on the user's wall clock, not in UTC.
 *
 * Each case uses a moment whose local day differs from its UTC day in whatever
 * zone the suite runs in: 00:30 local east of UTC (South Africa's 00:00–02:00
 * window), 23:30 local west of it (every evening in the Americas). In UTC itself
 * the two days never differ, so CI also runs the suite with TZ set far from UTC.
 */
import { buildAgenda } from '@/features/today/agenda';
import { startedToday } from '@/store/routinesStore';
import type { Habit, Routine, Task } from '@/types';

import { buildFindings } from './analytics/findings';
import { buildRoutineRuns } from './analytics/routines';
import { localDayOf } from './date';
import { routineStartedTimeOn } from './routineStatus';
import { isHabitDueOn } from './streak';
import { isTaskOpenOn, setAsideEntryOn } from './taskDay';

const TODAY = '2026-09-15';
const east = new Date(2026, 8, 15, 12).getTimezoneOffset() < 0;
const LOCAL = east ? new Date(2026, 8, 15, 0, 30) : new Date(2026, 8, 15, 23, 30);
const AT = LOCAL.toISOString();
const CLOCK = east ? '00:30' : '23:30';

beforeAll(() => {
  jest.useFakeTimers({ now: LOCAL });
});
afterAll(() => {
  jest.useRealTimers();
});

it('localDayOf reads the local calendar day', () => {
  expect(localDayOf(AT)).toBe(TODAY);
});

it('a routine started at the boundary started today', () => {
  const routine = { startedAt: AT } as Routine;
  expect(routineStartedTimeOn(routine, TODAY)).toBe(CLOCK);
  expect(startedToday(routine)).toBe(true);
});

it('a skip decided at the boundary about an earlier occurrence shows on today', () => {
  const task = {
    dueDate: '2026-09-16',
    completionLog: [{ date: '2026-09-13', status: 'skipped', completedAt: AT }],
  } as unknown as Task;
  expect(setAsideEntryOn(task, TODAY)).toBeDefined();
});

it('a decision logged at the boundary closes today off', () => {
  const task = {
    dueDate: TODAY,
    completed: false,
    completionLog: [{ date: TODAY, status: 'missed', completedAt: AT }],
  } as unknown as Task;
  expect(isTaskOpenOn(task, TODAY)).toBe(false);
});

it('Up next reads a catch-up at the boundary as every surface does: today still owed', () => {
  // Yesterday's ticked just after midnight. That settles yesterday, not today;
  // Up next used to drop today's occurrence for it while the Today card and
  // the Tasks tab still showed it owed.
  const caughtUp = {
    id: 't',
    title: 't',
    dueDate: TODAY,
    completed: false,
    recurrence: 'daily',
    completionLog: [{ date: '2026-09-14', status: 'completed', completedAt: AT }],
  } as unknown as Task;
  // Today's own, ticked at the same moment: done today on the local clock.
  const doneToday = {
    id: 'd',
    title: 'd',
    dueDate: '2026-09-16',
    completed: false,
    recurrence: 'daily',
    completionLog: [{ date: TODAY, status: 'completed', completedAt: AT }],
  } as unknown as Task;
  const agenda = buildAgenda({
    tasks: [caughtUp, doneToday],
    habits: [],
    routines: [],
    today: TODAY,
  } as never);
  expect(agenda.filter((i) => i.kind === 'task').map((i) => i.key)).toEqual(['task-t']);
  expect(isTaskOpenOn(caughtUp, TODAY)).toBe(true);
});

it('an interval habit created at the boundary is due on the day it was created', () => {
  const habit = { cadence: 'interval', intervalDays: 2, createdAt: AT } as unknown as Habit;
  expect(isHabitDueOn(habit, TODAY)).toBe(true);
});

it('a routine created at the boundary is counted from that local day', () => {
  const routine = {
    id: 'r',
    active: true,
    days: [],
    steps: [{ id: 's', title: 's' }],
    completedStepIds: [],
    createdAt: AT,
  } as unknown as Routine;
  const [run] = buildRoutineRuns([routine], 7, TODAY);
  expect(run!.days.map((d) => d.date)).toEqual([TODAY]);
});

it('a task due the day before and done at the boundary was one day late', () => {
  const tasks = Array.from({ length: 15 }, (_, i) => ({
    id: `t${i}`,
    dueDate: '2026-09-14',
    completedAt: AT,
  })) as unknown as Task[];
  const latency = buildFindings({ state: [], moods: [], habits: [], tasks }, 30, TODAY).find(
    (f) => f.id === 'task-latency',
  )!;
  expect(latency.statement).toBe('Tasks were typically completed 1 day after their due date.');
});
