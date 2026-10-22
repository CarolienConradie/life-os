import type { DayContext, Habit, Routine, Task } from '@/types';

import { buildAgenda } from './agenda';
import { buildDayPack, DAY_PACK_VERSION, type DayPack, type DayPackInput } from './dayPack';

// A Thursday; the week runs to Wednesday the 28th.
const TODAY = '2026-10-22';
const MADE = '2026-09-01T08:00:00.000Z';
/** A moment on `date` at `hh:mm` on this machine's clock, as an instant. */
const at = (date: string, hh: number, mm = 0) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y!, m! - 1, d!, hh, mm).toISOString();
};

function habit(patch: Partial<Habit> = {}): Habit {
  return {
    id: `h_${Math.random().toString(36).slice(2)}`,
    userId: 'u',
    name: 'Habit',
    icon: 'star-outline',
    color: '#7A8B6F',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: MADE,
    updatedAt: MADE,
    ...patch,
  } as Habit;
}

function routine(patch: Partial<Routine> = {}): Routine {
  return {
    id: `r_${Math.random().toString(36).slice(2)}`,
    userId: 'u',
    name: 'Routine',
    type: 'morning',
    days: [],
    steps: [{ id: 's1', title: 'Step' }],
    completedStepIds: [],
    active: true,
    createdAt: MADE,
    updatedAt: MADE,
    ...patch,
  } as Routine;
}

function task(patch: Partial<Task> = {}): Task {
  return {
    id: `t_${Math.random().toString(36).slice(2)}`,
    userId: 'u',
    title: 'Task',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: MADE,
    updatedAt: MADE,
    ...patch,
  } as Task;
}

function pack(input: Partial<DayPackInput>): DayPack {
  return buildDayPack({
    habits: [],
    routines: [],
    tasks: [],
    dayContext: [],
    today: TODAY,
    timeZone: 'Africa/Johannesburg',
    generatedAt: '2026-10-22T06:00:00.000Z',
    ...input,
  });
}

const day = (p: DayPack, date: string) => p.days.find((d) => d.date === date)!;
/** The days an item with this id is on. */
const daysOf = (p: DayPack, id: string) =>
  p.days.filter((d) => d.items.some((i) => i.id === id)).map((d) => d.date.slice(8));
const itemOn = (p: DayPack, date: string, id: string) =>
  day(p, date).items.find((i) => i.id === id);

describe('buildDayPack', () => {
  it('covers today and the six days after it', () => {
    const p = pack({});
    expect(p.version).toBe(DAY_PACK_VERSION);
    expect(p.generatedAt).toBe('2026-10-22T06:00:00.000Z');
    expect(p.timeZone).toBe('Africa/Johannesburg');
    expect(p.today).toBe(TODAY);
    expect(p.days.map((d) => d.date)).toEqual([
      '2026-10-22',
      '2026-10-23',
      '2026-10-24',
      '2026-10-25',
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
    ]);
  });

  describe('habits', () => {
    it('puts each habit on the days its schedule does', () => {
      const gym = habit({ cadence: 'specificDays', scheduleDays: [1, 3, 5] });
      const meditate = habit({
        cadence: 'interval',
        intervalDays: 2,
        intervalStartDate: '2026-10-20',
      });
      const rent = habit({ cadence: 'monthly', monthDay: 25 });
      const fourthThursday = habit({ cadence: 'nthWeekday', nthWeek: 4, nthWeekday: 4 });
      const p = pack({ habits: [gym, meditate, rent, fourthThursday] });
      expect(daysOf(p, gym.id)).toEqual(['23', '26', '28']);
      expect(daysOf(p, meditate.id)).toEqual(['22', '24', '26', '28']);
      expect(daysOf(p, rent.id)).toEqual(['25']);
      expect(daysOf(p, fourthThursday.id)).toEqual(['22']);
    });

    it('reads the schedule a habit had on each day', () => {
      // Daily until the 25th, Mondays only from the 26th.
      const h = habit({
        cadence: 'specificDays',
        scheduleDays: [1],
        scheduleLog: [
          { from: '2026-09-01', cadence: 'daily', targetPerPeriod: 1 },
          { from: '2026-10-26', cadence: 'specificDays', targetPerPeriod: 1, scheduleDays: [1] },
        ],
      });
      expect(daysOf(pack({ habits: [h] }), h.id)).toEqual(['22', '23', '24', '25', '26']);
    });

    it('marks each day done, skipped or open, with its count against the target', () => {
      const water = habit({
        targetPerPeriod: 8,
        unit: 'glasses',
        reminderTime: '08:00',
        completedDates: [TODAY, TODAY],
      });
      const walk = habit({
        completedDates: [TODAY],
        skips: [{ date: '2026-10-24', keepStreak: true, createdAt: MADE }],
      });
      const p = pack({ habits: [water, walk] });
      expect(itemOn(p, TODAY, water.id)).toEqual({
        kind: 'habit',
        id: water.id,
        time: '08:00',
        status: 'open',
        count: 2,
        target: 8,
      });
      expect(itemOn(p, TODAY, walk.id)).toMatchObject({ status: 'done', count: 1, target: 1 });
      expect(itemOn(p, '2026-10-23', walk.id)).toMatchObject({ status: 'open', count: 0 });
      expect(itemOn(p, '2026-10-24', walk.id)).toMatchObject({ status: 'skipped' });
    });

    it('counts a span habit across its span', () => {
      const read = habit({
        cadence: 'weekly',
        targetPerPeriod: 3,
        completedDates: ['2026-10-19', '2026-10-20'],
      });
      const p = pack({ habits: [read] });
      // Owed on any day of its week, so on every day.
      expect(daysOf(p, read.id)).toHaveLength(7);
      expect(itemOn(p, TODAY, read.id)).toMatchObject({
        status: 'open',
        count: 2,
        target: 3,
        span: { start: '2026-10-19', end: '2026-10-25' },
      });
      expect(itemOn(p, '2026-10-26', read.id)).toMatchObject({
        count: 0,
        span: { start: '2026-10-26', end: '2026-11-01' },
      });
    });

    it('carries the amount a measured habit logged that day', () => {
      const h = habit({
        measure: { kind: 'amount', target: 2000, unit: 'ml' },
        amountLog: [
          { date: TODAY, value: 500, at: null },
          { date: TODAY, value: 250, at: null },
        ],
      });
      const p = pack({ habits: [h] });
      expect(itemOn(p, TODAY, h.id)).toMatchObject({ amount: 750 });
      expect(itemOn(p, '2026-10-23', h.id)).toMatchObject({ amount: 0 });
      expect(p.habits[h.id]?.measure).toEqual({ kind: 'amount', target: 2000, unit: 'ml' });
    });

    it('leaves out what is owed nothing: quit, archived, paused, not yet begun, ended', () => {
      const quit = habit({ kind: 'quit' });
      const archived = habit({ archived: true });
      const paused = habit({
        pauses: [{ from: '2026-10-23', until: '2026-10-24', createdAt: MADE }],
      });
      const later = habit({ startDate: '2026-10-26' });
      const ended = habit({ endDate: '2026-10-23' });
      const p = pack({ habits: [quit, archived, paused, later, ended] });
      expect(daysOf(p, quit.id)).toEqual([]);
      expect(daysOf(p, archived.id)).toEqual([]);
      expect(daysOf(p, paused.id)).toEqual(['22', '25', '26', '27', '28']);
      expect(daysOf(p, later.id)).toEqual(['26', '27', '28']);
      expect(daysOf(p, ended.id)).toEqual(['22', '23']);
      expect(Object.keys(p.habits)).not.toContain(quit.id);
      expect(Object.keys(p.habits)).not.toContain(archived.id);
    });
  });

  describe('routines', () => {
    it('lists a routine on its days, with that day’s steps in order', () => {
      const water = habit();
      const morning = routine({
        steps: [
          { id: 's1', title: 'Water', timeBlock: '06:30', habit: { id: water.id, amount: 250 } },
          { id: 's2', title: 'Journal', days: [1, 2, 3, 4, 5], essential: true },
          { id: 's3', title: 'Walk', optional: true, durationMinutes: 20, emoji: '🚶' },
        ],
      });
      const weekend = routine({ days: [6, 0], startTime: '10:00' });
      const p = pack({ habits: [water], routines: [morning, weekend] });

      expect(itemOn(p, TODAY, morning.id)).toEqual({
        kind: 'routine',
        id: morning.id,
        time: '06:30',
        status: 'notStarted',
        steps: ['s1', 's2', 's3'],
      });
      // No journal at the weekend.
      expect(itemOn(p, '2026-10-24', morning.id)).toMatchObject({ steps: ['s1', 's3'] });
      expect(daysOf(p, weekend.id)).toEqual(['24', '25']);
      expect(itemOn(p, '2026-10-24', weekend.id)).toMatchObject({ time: '10:00' });

      // Defined once, with every step and the habit a tick counts toward.
      expect(p.routines[morning.id]).toEqual({
        name: 'Routine',
        type: 'morning',
        steps: [
          { id: 's1', title: 'Water', time: '06:30', habit: { id: water.id, amount: 250 } },
          { id: 's2', title: 'Journal', essential: true },
          { id: 's3', title: 'Walk', emoji: '🚶', minutes: 20, optional: true },
        ],
      });
    });

    it('leaves out a routine that is inactive, on demand or empty', () => {
      const inactive = routine({ active: false });
      const onDemand = routine({ onDemand: true });
      const empty = routine({ steps: [] });
      const p = pack({ routines: [inactive, onDemand, empty] });
      expect(p.days.every((d) => d.items.length === 0)).toBe(true);
      expect(p.routines).toEqual({});
    });

    it('shows today’s progress on today only, placed where it started', () => {
      const r = routine({
        steps: [
          { id: 's1', title: 'One', timeBlock: '06:30' },
          { id: 's2', title: 'Two' },
          { id: 's3', title: 'Three' },
        ],
        completedStepIds: ['s1'],
        skippedStepIds: ['s2'],
        lastCompletedOn: TODAY,
        startedAt: at(TODAY, 6, 10),
      });
      const p = pack({ routines: [r] });
      expect(itemOn(p, TODAY, r.id)).toMatchObject({
        time: '06:10',
        status: 'inProgress',
        done: ['s1'],
        skipped: ['s2'],
      });
      const tomorrow = itemOn(p, '2026-10-23', r.id);
      expect(tomorrow).toMatchObject({ time: '06:30', status: 'notStarted' });
      expect(tomorrow).not.toHaveProperty('done');
      expect(tomorrow).not.toHaveProperty('skipped');
    });

    it('keeps a settled routine on its day, saying how it settled', () => {
      const planB = routine({ name: 'Plan B', onDemand: true });
      const morning = routine({
        startTime: '07:00',
        swapLog: [{ date: TODAY, withRoutineId: planB.id, at: at(TODAY, 7) }],
      });
      const evening = routine({ type: 'evening', skippedOn: TODAY, skippedDates: [TODAY] });
      const p = pack({ routines: [morning, planB, evening] });
      expect(itemOn(p, TODAY, morning.id)).toMatchObject({ status: 'replaced' });
      expect(itemOn(p, TODAY, evening.id)).toMatchObject({ status: 'skipped' });
      // The stand-in is on the day only for the slot it took, at that slot's time.
      expect(itemOn(p, TODAY, planB.id)).toMatchObject({ insteadOf: morning.id, time: '07:00' });
      expect(daysOf(p, planB.id)).toEqual(['22']);
    });
  });

  describe('tasks', () => {
    it('puts a repeat on the days its rule lands on', () => {
      const plants = task({
        recurrence: 'daily',
        recurrenceRule: { freq: 'day', every: 3, start: TODAY },
        dueDate: TODAY,
      });
      const standup = task({ recurrence: 'weekdays', dueDate: TODAY, dueTime: '09:00' });
      const p = pack({ tasks: [plants, standup] });
      expect(daysOf(p, plants.id)).toEqual(['22', '25', '28']);
      expect(daysOf(p, standup.id)).toEqual(['22', '23', '26', '27', '28']);
      expect(itemOn(p, '2026-10-25', plants.id)).toEqual({
        kind: 'task',
        id: plants.id,
        title: 'Task',
        occurrence: '2026-10-25',
        done: false,
        priority: 'none',
      });
    });

    it('carries an overdue task on today only, first, citing the day it was due', () => {
      const rent = task({ title: 'Pay rent', dueDate: '2026-10-20', priority: 'high' });
      const p = pack({ tasks: [rent], habits: [habit({ reminderTime: '06:00' })] });
      expect(daysOf(p, rent.id)).toEqual(['22']);
      expect(day(p, TODAY).items[0]).toMatchObject({
        id: rent.id,
        occurrence: '2026-10-20',
        overdue: true,
        done: false,
      });
    });

    it('carries an overdue repeat on today, and its later days as their own', () => {
      const daily = task({ recurrence: 'daily', dueDate: '2026-10-21' });
      const p = pack({ tasks: [daily] });
      expect(itemOn(p, TODAY, daily.id)).toMatchObject({ occurrence: '2026-10-21', overdue: true });
      expect(itemOn(p, '2026-10-23', daily.id)).toMatchObject({ occurrence: '2026-10-23' });
      expect(itemOn(p, '2026-10-23', daily.id)).not.toHaveProperty('overdue');
    });

    it('keeps what was done on its day, as done, and drops what was set aside', () => {
      const standup = task({
        recurrence: 'daily',
        dueDate: '2026-10-23',
        completionLog: [
          { date: TODAY, status: 'completed', completedAt: at(TODAY, 9, 5) },
          { date: '2026-10-25', status: 'skipped', completedAt: at(TODAY, 9, 6) },
        ],
      });
      const bread = task({
        dueDate: TODAY,
        completed: true,
        completedAt: at(TODAY, 0, 30),
      });
      const p = pack({ tasks: [standup, bread] });
      expect(itemOn(p, TODAY, standup.id)).toMatchObject({ done: true, occurrence: TODAY });
      expect(itemOn(p, '2026-10-23', standup.id)).toMatchObject({ done: false });
      expect(daysOf(p, standup.id)).not.toContain('25');
      expect(itemOn(p, TODAY, bread.id)).toMatchObject({ done: true });
      expect(daysOf(p, bread.id)).toEqual(['22']);
    });

    it('puts a planned task on the day it is planned for', () => {
      const report = task({ plannedOn: '2026-10-24', dueDate: '2026-11-02' });
      const undated = task({ plannedOn: TODAY });
      const p = pack({ tasks: [report, undated] });
      expect(daysOf(p, report.id)).toEqual(['24']);
      expect(itemOn(p, '2026-10-24', report.id)).toMatchObject({ planned: true });
      expect(itemOn(p, TODAY, undated.id)).toMatchObject({ planned: true, occurrence: TODAY });
    });

    it('reads an occurrence moved on its own as moved', () => {
      const gym = task({
        recurrence: 'daily',
        dueDate: TODAY,
        dueTime: '07:00',
        estimateMinutes: 45,
        overrides: { '2026-10-24': { dueTime: '18:00', title: 'Gym, late' } },
      });
      const p = pack({ tasks: [gym] });
      expect(itemOn(p, '2026-10-23', gym.id)).toMatchObject({ title: 'Task', time: '07:00' });
      expect(itemOn(p, '2026-10-24', gym.id)).toMatchObject({
        title: 'Gym, late',
        time: '18:00',
        minutes: 45,
      });
    });
  });

  it('puts day context on its day', () => {
    const context = (date: string, kind: DayContext['kind'], note?: string): DayContext => ({
      id: `c_${date}`,
      userId: 'u',
      date,
      kind,
      note,
      createdAt: MADE,
    });
    const p = pack({
      dayContext: [
        context('2026-10-24', 'travel', 'Cape Town'),
        context('2026-10-24', 'deadline'),
        context('2026-10-30', 'illness'),
      ],
    });
    expect(day(p, '2026-10-24').context).toEqual([
      { kind: 'travel', note: 'Cape Town' },
      { kind: 'deadline' },
    ]);
    expect(p.days.filter((d) => d.context.length > 0).map((d) => d.date)).toEqual(['2026-10-24']);
  });

  it('orders each day as Up next does', () => {
    const lateHabit = habit({ name: 'late', reminderTime: '20:00' });
    const anytimeHabit = habit({ name: 'anytime' });
    const morning = routine({ steps: [{ id: 's1', title: 'One', timeBlock: '06:30' }] });
    const anytimeRoutine = routine({ type: 'custom' });
    const standup = task({ recurrence: 'weekdays', dueDate: TODAY, dueTime: '09:00' });
    const errand = task({ dueDate: TODAY, dueTime: 'afternoon' });
    const anytimeTask = task({ dueDate: TODAY });
    const overdue = task({ dueDate: '2026-10-15' });
    const p = pack({
      habits: [lateHabit, anytimeHabit],
      routines: [morning, anytimeRoutine],
      tasks: [anytimeTask, errand, standup, overdue],
    });
    expect(day(p, TODAY).items.map((i) => i.id)).toEqual([
      overdue.id,
      morning.id,
      standup.id,
      errand.id,
      lateHabit.id,
      anytimeRoutine.id,
      anytimeTask.id,
      anytimeHabit.id,
    ]);
  });

  it('agrees with Up next about what is still to do today', () => {
    const habits = [
      habit({ reminderTime: '08:00' }),
      habit({ completedDates: [TODAY] }),
      habit({ cadence: 'weekly', targetPerPeriod: 2, completedDates: ['2026-10-19'] }),
      habit({ skips: [{ date: TODAY, keepStreak: false, createdAt: MADE }] }),
    ];
    const routines = [
      routine({ steps: [{ id: 's1', title: 'One', timeBlock: '06:30' }] }),
      routine({
        steps: [{ id: 's1', title: 'One' }],
        completedStepIds: ['s1'],
        lastCompletedOn: TODAY,
      }),
      routine({ days: [0] }),
    ];
    const tasks = [
      task({ dueDate: '2026-10-19' }),
      task({ recurrence: 'daily', dueDate: TODAY, dueTime: '09:00' }),
      task({
        recurrence: 'daily',
        dueDate: '2026-10-23',
        completionLog: [{ date: TODAY, status: 'completed', completedAt: at(TODAY, 8) }],
      }),
      task({ plannedOn: TODAY }),
      task({ dueDate: '2026-10-25' }),
    ];
    const p = pack({ habits, routines, tasks });
    const stillToDo = day(p, TODAY)
      .items.filter((i) =>
        i.kind === 'habit'
          ? i.status === 'open'
          : i.kind === 'routine'
            ? i.status === 'notStarted' || i.status === 'inProgress'
            : !i.done,
      )
      .map((i) => `${i.kind}-${i.id}`);
    const upNext = buildAgenda({
      habits,
      routines,
      tasks,
      today: TODAY,
      phase: 'afternoon',
      morningDone: true,
      reflectionDone: true,
    }).map((i) => i.key);
    expect(stillToDo).toEqual(upNext);
    expect(stillToDo.length).toBeGreaterThan(4);
  });
});
