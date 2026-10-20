import { DEFAULT_REMINDER_PREFS } from '@/constants/reminders';
import { pushPlan, taskDigestPlan, taskReminderPlan } from '@/services/reminderScheduler';
import { useTasksStore } from '@/store/tasksStore';
import type { Task } from '@/types';
import { bucketTasksForDay, isTaskOpenOn } from '@/utils';
import { buildDayTimeline } from '@/utils/dayTimeline';

import { buildSections } from './taskViews';

/**
 * A plan for a day and Someday (migration 0065), across the store, the day's
 * rule, the Tasks tab's views and reminders. Tuesday 20 October 2026.
 */
const TODAY = '2026-10-20';
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T07:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

function mk(id: string, over: Partial<Task> = {}): Task {
  return {
    id,
    userId: 'u',
    title: id,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  } as Task;
}

beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
});

const keys = (tasks: Task[], view: 'today' | 'upcoming' | 'all') =>
  Object.fromEntries(
    buildSections(tasks, view, 'all', 'due').map((s) => [
      s.key,
      s.data.map((i) => ('task' in i ? i.task.id : i.id)),
    ]),
  );

describe('a plan puts a task on a day without making it due', () => {
  it('is on that day’s list everywhere, and its due date stays', () => {
    const t = mk('plan', { plannedOn: TODAY, dueDate: '2026-10-27' });
    expect(isTaskOpenOn(t, TODAY)).toBe(true);
    expect(bucketTasksForDay([t], TODAY).open.map((x) => x.id)).toEqual(['plan']);
    expect(keys([t], 'today').today).toEqual(['plan']);
    expect(buildDayTimeline([t], TODAY).unscheduled.map((u) => u.task.id)).toEqual(['plan']);
  });

  it('does not carry a missed plan forward as overdue', () => {
    const t = mk('yesterday', { plannedOn: '2026-10-19' });
    expect(isTaskOpenOn(t, TODAY)).toBe(false);
    expect(keys([t], 'today')).toMatchObject({ anytime: ['yesterday'] });
    expect(keys([t], 'today').overdue).toBeUndefined();
  });

  it('keeps an overdue task in Overdue when it is also planned today', () => {
    const t = mk('late', { plannedOn: TODAY, dueDate: '2026-10-15' });
    const today = keys([t], 'today');
    expect(today.overdue).toEqual(['late']);
    expect(today.today ?? []).toEqual([]);
  });

  it('puts a task planned for a day ahead on that day in Upcoming, not in Anytime', () => {
    const t = mk('fri', { plannedOn: '2026-10-23' });
    expect(keys([t], 'upcoming')['2026-10-23']).toEqual(['fri']);
    expect(keys([t], 'today').anytime).toBeUndefined();
  });

  it('gives the evening its own section', () => {
    const tasks = [
      mk('morning', { dueDate: TODAY, dueTime: '09:00' }),
      mk('bill', { dueDate: TODAY, dueTime: 'evening' }),
    ];
    const today = keys(tasks, 'today');
    expect(today.today).toEqual(['morning']);
    expect(today.evening).toEqual(['bill']);
  });
});

describe('Someday', () => {
  it('keeps a parked task off Today and Anytime, in a list of its own under All', () => {
    const t = mk('sourdough', { someday: true });
    expect(keys([t], 'today').anytime).toBeUndefined();
    expect(keys([t], 'all').someday).toEqual(['sourdough']);
  });

  it('parks one-offs only, clearing their dates; a plan or a date brings one back', async () => {
    useTasksStore.setState({
      tasks: [
        mk('a', { dueDate: '2026-10-22', plannedOn: TODAY }),
        mk('r', { recurrence: 'daily', dueDate: TODAY }),
      ],
    });
    await useTasksStore.getState().setSomeday(['a', 'r'], true);
    const [a, r] = useTasksStore.getState().tasks;
    expect(a).toMatchObject({ someday: true, dueDate: undefined, plannedOn: undefined });
    expect(r!.someday).toBeUndefined();

    await useTasksStore.getState().planFor(['a'], TODAY);
    expect(useTasksStore.getState().tasks[0]).toMatchObject({ someday: false, plannedOn: TODAY });

    await useTasksStore.getState().setSomeday(['a'], true);
    await useTasksStore.getState().reschedule('a', '2026-10-30');
    expect(useTasksStore.getState().tasks[0]).toMatchObject({
      someday: false,
      dueDate: '2026-10-30',
    });
  });

  it('undoes a park exactly: its dates come back', async () => {
    const before = mk('b', { dueDate: '2026-10-22', plannedOn: TODAY });
    useTasksStore.setState({ tasks: [before] });
    await useTasksStore.getState().setSomeday(['b'], true);
    await useTasksStore.getState().revert(before);
    expect(useTasksStore.getState().tasks[0]).toMatchObject({
      someday: false,
      dueDate: '2026-10-22',
      plannedOn: TODAY,
    });
  });

  it('is not added with a date: a date wins', async () => {
    await useTasksStore.getState().add({
      title: 'x',
      category: 'personal',
      priority: 'none',
      recurrence: 'none',
      dueDate: '2026-10-22',
      someday: true,
    });
    expect(useTasksStore.getState().tasks[0]!.someday).toBeUndefined();
  });
});

describe('reminders for a planned task', () => {
  const NOW = new Date(`${TODAY}T07:00:00`);

  it('reminds once, on the planned day while it is ahead, not on the due day too', () => {
    const t = mk('call', {
      plannedOn: '2026-10-21',
      dueDate: '2026-10-23',
      dueTime: '09:00',
      reminderEnabled: true,
    });
    expect(taskReminderPlan([t], NOW).map((r) => r.id)).toEqual(['task-call-2026-10-21']);
  });

  it('reminds a planned task with no due date at all', () => {
    const t = mk('frame', { plannedOn: TODAY, dueTime: '18:00', reminderEnabled: true });
    expect(taskReminderPlan([t], NOW).map((r) => r.id)).toEqual(['task-frame-2026-10-20']);
  });

  it('lists a planned task in the summary for its day', () => {
    const t = mk('frame', { title: 'Frame the photos', plannedOn: '2026-10-22' });
    const thursday = taskDigestPlan([t], '08:00', NOW).find((r) => r.id === 'tasks-2026-10-22');
    expect(thursday?.body).toBe('1 task: Frame the photos.');
  });

  it('never reminds a parked task', () => {
    const t = mk('p', { someday: true, dueTime: '09:00', reminderEnabled: true });
    const prefs = { ...DEFAULT_REMINDER_PREFS, enabled: true };
    const plan = pushPlan(
      { prefs, habits: [], routines: [], checkIns: [], reflections: [], tasks: [t] },
      NOW,
    );
    expect(plan.filter((r) => r.id.startsWith('task-'))).toEqual([]);
  });
});
