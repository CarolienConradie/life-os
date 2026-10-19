import type { Habit, Routine, Task } from '@/types';

import { buildAgenda, routineAgendaTime } from './agenda';

const BASE = '2026-07-26';
const HABITS_MADE = '2026-07-01T00:00:00.000Z';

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
    // Made before the day being planned: a habit is never due before it
    // existed, and a fixture made "now" would be, on a July BASE.
    createdAt: HABITS_MADE,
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
        routine({
          id: 'done',
          steps: [{ id: 's1', title: 'a' }],
          completedStepIds: ['s1'],
          lastCompletedOn: BASE,
        }),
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

  it('drops a routine stopped early or skipped after starting, and keeps one under way', () => {
    const at = `${BASE}T07:00:00.000Z`;
    const items = buildAgenda({
      routines: [
        routine({
          id: 'stopped',
          steps: [
            { id: 's1', title: 'a' },
            { id: 's2', title: 'b' },
          ],
          completedStepIds: ['s1'],
          lastCompletedOn: BASE,
          startLog: [{ date: BASE, at, stoppedAt: `${BASE}T07:20:00.000Z` }],
        }),
        routine({
          id: 'skipped',
          steps: [
            { id: 's1', title: 'a' },
            { id: 's2', title: 'b' },
          ],
          completedStepIds: ['s1'],
          lastCompletedOn: BASE,
          skippedOn: BASE,
          skippedDates: [BASE],
        }),
        routine({
          id: 'going',
          steps: [
            { id: 's1', title: 'a' },
            { id: 's2', title: 'b' },
          ],
          completedStepIds: ['s1'],
          lastCompletedOn: BASE,
        }),
      ],
      tasks: [],
      habits: [],
      today: BASE,
      phase: 'midday',
      morningDone: true,
      reflectionDone: true,
    });
    expect(items.map((i) => i.key)).toEqual(['routine-going']);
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

describe('buildAgenda — overdue leads the queue', () => {
  const base = {
    routines: [],
    habits: [],
    today: BASE,
    phase: 'morning' as const,
    morningDone: true,
    reflectionDone: true,
  };

  it('puts an overdue task above an earlier-timed task due today', () => {
    // Sorting purely by time put a task due last week among today's morning
    // items, because an overdue task's due *time* stops meaning anything once
    // its due *date* has passed.
    const items = buildAgenda({
      ...base,
      tasks: [
        task({ id: 'today-8am', title: 'today 8am', dueDate: BASE, dueTime: '08:00' }),
        task({ id: 'late', title: 'late', dueDate: '2026-07-19', dueTime: '23:00' }),
      ],
    });
    expect(items.map((i) => i.key)).toEqual(['task-late', 'task-today-8am']);
  });

  it('orders several overdue tasks oldest first', () => {
    const items = buildAgenda({
      ...base,
      tasks: [
        task({ id: 'recent', title: 'recent', dueDate: '2026-07-24', dueTime: '06:00' }),
        task({ id: 'ancient', title: 'ancient', dueDate: '2026-07-10', dueTime: '22:00' }),
      ],
    });
    expect(items.map((i) => i.key)).toEqual(['task-ancient', 'task-recent']);
  });

  it('keeps overdue above habits and routines too', () => {
    const items = buildAgenda({
      ...base,
      tasks: [task({ id: 'late', title: 'late', dueDate: '2026-07-19' })],
      habits: [habit({ id: 'h1', name: 'habit', reminderTime: '06:00' })],
    });
    expect(items[0]!.key).toBe('task-late');
  });

  it('leaves same-day ordering by time untouched', () => {
    const items = buildAgenda({
      ...base,
      tasks: [
        task({ id: 'late-in-day', title: 'late in day', dueDate: BASE, dueTime: '17:00' }),
        task({ id: 'early', title: 'early', dueDate: BASE, dueTime: '07:00' }),
      ],
    });
    expect(items.map((i) => i.key)).toEqual(['task-early', 'task-late-in-day']);
  });
});

describe('Up next reads today from the same rule as every other surface', () => {
  /** An instant on BASE at a local wall-clock time. */
  const onBase = (hour: number) => {
    const d = new Date(`${BASE}T00:00:00`);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const build = (tasks: Task[]) =>
    buildAgenda({
      routines: [],
      tasks,
      habits: [],
      today: BASE,
      phase: 'midday',
      morningDone: true,
      reflectionDone: true,
    }).filter((i) => i.kind === 'task');

  it('keeps today’s occurrence after yesterday’s is caught up this morning', () => {
    // Yesterday's ticked at 9am today, late; the roll landed on today, which
    // is still owed. Up next used to drop it because something about the task
    // had been settled today.
    const daily = task({
      id: 'daily',
      recurrence: 'daily',
      dueDate: BASE,
      completionLog: [{ date: '2026-07-25', status: 'completed', completedAt: onBase(9) }],
    });
    expect(build([daily]).map((i) => i.key)).toEqual(['task-daily']);
  });

  it('leaves a task out once today’s own occurrence is done or set aside', () => {
    const done = task({
      id: 'done',
      recurrence: 'daily',
      dueDate: '2026-07-27',
      completionLog: [{ date: BASE, status: 'completed', completedAt: onBase(9) }],
    });
    const skipped = task({
      id: 'skipped',
      recurrence: 'daily',
      dueDate: '2026-07-27',
      completionLog: [{ date: BASE, status: 'skipped', completedAt: onBase(9) }],
    });
    expect(build([done, skipped])).toEqual([]);
  });

  it('shows an overdue occurrence as its own override reads', () => {
    const plants = task({
      id: 'plants',
      recurrence: 'weekly',
      dueDate: '2026-07-22',
      dueTime: '08:00',
      overrides: { '2026-07-22': { title: 'Water the plants (balcony)' } },
    });
    const [item] = build([plants]);
    expect(item?.kind === 'task' && item.task.title).toBe('Water the plants (balcony)');
  });
});
