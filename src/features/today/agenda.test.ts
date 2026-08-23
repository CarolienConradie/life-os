import type { Habit, Routine, Task } from '@/types';

import { buildAgenda, routineAgendaTime } from './agenda';

const BASE = '2026-07-26';

function task(patch: Partial<Task> = {}): Task {
  const now = new Date().toISOString();
  return {
    id: `t_${Math.random().toString(36).slice(2)}`,
    userId: 'local',
    title: 'Task',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...patch,
  } as Task;
}

function habit(patch: Partial<Habit> = {}): Habit {
  const now = new Date().toISOString();
  return {
    id: `h_${Math.random().toString(36).slice(2)}`,
    userId: 'local',
    name: 'Habit',
    icon: 'star-outline',
    color: '#7A8B6F',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...patch,
  } as Habit;
}

function routine(patch: Partial<Routine> = {}): Routine {
  const now = new Date().toISOString();
  return {
    id: `r_${Math.random().toString(36).slice(2)}`,
    userId: 'local',
    name: 'Routine',
    type: 'morning',
    days: [],
    steps: [{ id: 's1', title: 'Step' }],
    completedStepIds: [],
    active: true,
    createdAt: now,
    updatedAt: now,
    ...patch,
  } as Routine;
}

describe('buildAgenda', () => {
  it('merges routines, tasks and habits ordered by time, timeless last', () => {
    const items = buildAgenda({
      routines: [routine({ id: 'r1', name: 'Morning', steps: [{ id: 's1', title: 'a' }] })],
      tasks: [
        task({ id: 't-am', title: 'Early', dueDate: BASE, dueTime: '08:00' }),
        task({ id: 't-none', title: 'Whenever', dueDate: BASE }),
      ],
      habits: [habit({ id: 'h1', reminderTime: '18:00', reminderEnabled: true })],
      today: BASE,
      phase: 'midday',
      morningDone: true,
      reflectionDone: true,
    });
    // Morning routine (07:00 default) → task 08:00 → habit 18:00 → timeless task.
    expect(items.map((i) => i.key)).toEqual(['routine-r1', 'task-t-am', 'habit-h1', 'task-t-none']);
  });

  it('orders day parts Morning → Afternoon → Evening among timed items', () => {
    const items = buildAgenda({
      routines: [],
      tasks: [
        task({ id: 't-eve', title: 'Wind down', dueDate: BASE, dueTime: 'evening' }),
        task({ id: 't-10', title: 'Standup', dueDate: BASE, dueTime: '10:00' }),
        task({ id: 't-morn', title: 'Gratitudes', dueDate: BASE, dueTime: 'morning' }),
        task({ id: 't-aft', title: 'Deep work', dueDate: BASE, dueTime: 'afternoon' }),
      ],
      habits: [],
      today: BASE,
      phase: 'midday',
      morningDone: true,
      reflectionDone: true,
    });
    // Day parts sort at their representative times (09:00/14:00/19:00).
    expect(items.map((i) => i.key)).toEqual([
      'task-t-morn',
      'task-t-10',
      'task-t-aft',
      'task-t-eve',
    ]);
  });

  it('includes the morning ritual only in the morning, before timed items', () => {
    const withRitual = buildAgenda({
      routines: [],
      tasks: [task({ id: 't1', dueDate: BASE, dueTime: '09:00' })],
      habits: [],
      today: BASE,
      phase: 'morning',
      morningDone: false,
      reflectionDone: true,
    });
    expect(withRitual[0]!.kind).toBe('morning');

    const afternoon = buildAgenda({
      routines: [],
      tasks: [],
      habits: [],
      today: BASE,
      phase: 'afternoon',
      morningDone: false,
      reflectionDone: true,
    });
    expect(afternoon).toHaveLength(0);
  });

  it('drops rituals the user skipped for the day', () => {
    const morning = buildAgenda({
      routines: [],
      tasks: [],
      habits: [],
      today: BASE,
      phase: 'morning',
      morningDone: false,
      reflectionDone: true,
      morningSkipped: true,
    });
    expect(morning).toHaveLength(0);

    const evening = buildAgenda({
      routines: [],
      tasks: [],
      habits: [],
      today: BASE,
      phase: 'evening',
      morningDone: true,
      reflectionDone: false,
      eveningSkipped: true,
    });
    expect(evening).toHaveLength(0);
  });

  it('excludes completed tasks, done/skipped habits, and fully-handled routines', () => {
    const items = buildAgenda({
      routines: [
        routine({ id: 'done', steps: [{ id: 's1', title: 'a' }], completedStepIds: ['s1'] }),
      ],
      tasks: [task({ id: 'done', completed: true, dueDate: BASE })],
      habits: [habit({ id: 'done', completedDates: [BASE] })],
      today: BASE,
      phase: 'midday',
      morningDone: true,
      reflectionDone: true,
    });
    expect(items).toHaveLength(0);
  });

  describe('linger', () => {
    const base = {
      routines: [],
      tasks: [],
      today: BASE,
      phase: 'midday' as const,
      morningDone: true,
      reflectionDone: true,
    };

    it('drops a completed habit by default', () => {
      const done = habit({ id: 'h1', completedDates: [BASE] });
      expect(buildAgenda({ ...base, habits: [done] })).toHaveLength(0);
    });

    it('keeps a completed habit while it is lingering', () => {
      const done = habit({ id: 'h1', completedDates: [BASE] });
      const items = buildAgenda({ ...base, habits: [done], linger: new Set(['h1']) });
      expect(items.map((i) => i.key)).toEqual(['habit-h1']);
    });

    it('keeps a skipped habit while it is lingering', () => {
      const skipped = habit({
        id: 'h1',
        skips: [{ date: BASE, keepStreak: true, createdAt: new Date().toISOString() }],
      });
      expect(buildAgenda({ ...base, habits: [skipped] })).toHaveLength(0);
      expect(buildAgenda({ ...base, habits: [skipped], linger: new Set(['h1']) })).toHaveLength(1);
    });

    it('lingering an unrelated id changes nothing', () => {
      const done = habit({ id: 'h1', completedDates: [BASE] });
      expect(buildAgenda({ ...base, habits: [done], linger: new Set(['other']) })).toHaveLength(0);
    });

    it('never resurrects an archived or out-of-cadence habit', () => {
      const archived = habit({ id: 'h1', archived: true, completedDates: [BASE] });
      expect(buildAgenda({ ...base, habits: [archived], linger: new Set(['h1']) })).toHaveLength(0);
    });
  });

  it('routineAgendaTime uses the earliest step time, else a type default', () => {
    expect(
      routineAgendaTime(
        routine({
          steps: [
            { id: 'a', title: 'a', timeBlock: '07:30' },
            { id: 'b', title: 'b', timeBlock: '06:45' },
          ],
        }),
      ),
    ).toBe('06:45');
    expect(routineAgendaTime(routine({ type: 'evening', steps: [{ id: 'a', title: 'a' }] }))).toBe(
      '20:00',
    );
  });
});
