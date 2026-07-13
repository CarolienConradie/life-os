import type { Task } from '@/types';
import { todayISO } from '@/utils';

import {
  selectDueOrOverdue,
  selectDueToday,
  selectOverdue,
  useTasksStore,
} from './tasksStore';

function mk(patch: Partial<Task> = {}): Task {
  const now = new Date().toISOString();
  return {
    id: `task_${Math.random().toString(36).slice(2)}`,
    userId: 'local',
    title: 'A task',
    description: undefined,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    dueDate: undefined,
    dueTime: undefined,
    reminderEnabled: undefined,
    recurrenceDays: undefined,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...patch,
  } as Task;
}

beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
});

describe('task selectors', () => {
  const today = todayISO();

  const overdueTask = mk({ id: 'o1', dueDate: '2020-01-01' });
  const todayTask = mk({ id: 't1', dueDate: today });
  const futureTask = mk({ id: 'f1', dueDate: '2099-01-01' });
  const doneToday = mk({ id: 'd1', dueDate: today, completed: true });
  const noDate = mk({ id: 'n1' });

  beforeEach(() => {
    useTasksStore.setState({
      tasks: [overdueTask, todayTask, futureTask, doneToday, noDate],
      loaded: true,
    });
  });

  it('selectDueToday matches only strictly-today, open tasks', () => {
    const result = selectDueToday(useTasksStore.getState());
    expect(result.map((t) => t.id)).toEqual(['t1']);
  });

  it('selectOverdue matches only strictly-before-today, open tasks', () => {
    const result = selectOverdue(useTasksStore.getState());
    expect(result.map((t) => t.id)).toEqual(['o1']);
  });

  it('selectDueOrOverdue matches both today and before-today, open tasks', () => {
    const result = selectDueOrOverdue(useTasksStore.getState());
    expect(result.map((t) => t.id).sort()).toEqual(['o1', 't1']);
  });

  it('all selectors exclude completed tasks even when due today', () => {
    expect(selectDueToday(useTasksStore.getState()).find((t) => t.id === 'd1')).toBeUndefined();
    expect(selectDueOrOverdue(useTasksStore.getState()).find((t) => t.id === 'd1')).toBeUndefined();
  });

  it('all selectors exclude tasks without a due date', () => {
    expect(selectDueToday(useTasksStore.getState()).find((t) => t.id === 'n1')).toBeUndefined();
    expect(selectOverdue(useTasksStore.getState()).find((t) => t.id === 'n1')).toBeUndefined();
    expect(selectDueOrOverdue(useTasksStore.getState()).find((t) => t.id === 'n1')).toBeUndefined();
  });
});

describe('task mutations (local)', () => {
  it('add prepends a new task', async () => {
    await useTasksStore.getState().add({
      title: 'Fresh',
      category: 'personal',
      priority: 'high',
      recurrence: 'none',
    });
    const tasks = useTasksStore.getState().tasks;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.title).toBe('Fresh');
    expect(tasks[0]!.priority).toBe('high');
    expect(tasks[0]!.completed).toBe(false);
  });

  it('toggle flips a non-recurring task and stamps completedAt', async () => {
    const t = mk({ id: 'x1' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().toggle('x1');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completed).toBe(true);
    expect(after.completedAt).not.toBeNull();
  });

  it('toggle on a recurring task rolls the due date forward and keeps it open', async () => {
    const t = mk({
      id: 'r1',
      dueDate: '2026-07-08',
      recurrence: 'daily',
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().toggle('r1');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completed).toBe(false);
    expect(after.dueDate).toBe('2026-07-09');
  });

  it('remove deletes a task; restore reinserts it at the front', async () => {
    const t = mk({ id: 'x2', title: 'gone' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().remove('x2');
    expect(useTasksStore.getState().tasks).toHaveLength(0);
    await useTasksStore.getState().restore(t);
    expect(useTasksStore.getState().tasks[0]!.id).toBe('x2');
  });

  it('reschedule updates only the due date', async () => {
    const t = mk({ id: 'x3', title: 'shift' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().reschedule('x3', '2026-12-25');
    expect(useTasksStore.getState().tasks[0]!.dueDate).toBe('2026-12-25');
  });
});
