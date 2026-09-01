import type { Task } from '@/types';
import { addDays, todayISO } from '@/utils';
import { resolveOccurrence } from '@/utils/recurrence';

import {
  isCompletedToday,
  selectDashboardTasks,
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

  it('selectDashboardTasks includes open due/overdue tasks only', () => {
    // `doneToday` in the shared fixture is completed but has no `completedAt`
    // stamp, so it reads as "done earlier, not today" and stays out of the card.
    const result = selectDashboardTasks(useTasksStore.getState());
    expect(result.map((t) => t.id)).toEqual(['o1', 't1']);
  });

  it('selectDashboardTasks demotes today-completed tasks to the bottom', () => {
    useTasksStore.setState({
      tasks: [
        mk({ id: 'done', dueDate: today, completed: true, completedAt: `${today}T09:00:00.000Z` }),
        mk({ id: 'open', dueDate: today }),
      ],
      loaded: true,
    });
    const result = selectDashboardTasks(useTasksStore.getState());
    expect(result.map((t) => t.id)).toEqual(['open', 'done']);
  });

  it('selectDashboardTasks keeps a recurring task completed today even after its due date rolls forward', () => {
    useTasksStore.setState({
      tasks: [
        mk({
          id: 'rec',
          dueDate: '2099-01-01',
          recurrence: 'daily',
          completionLog: [
            { date: today, status: 'completed', completedAt: `${today}T09:00:00.000Z` },
          ],
        }),
      ],
      loaded: true,
    });
    expect(selectDashboardTasks(useTasksStore.getState()).map((t) => t.id)).toEqual(['rec']);
  });

  it('selectDashboardTasks keeps today\u2019s skipped occurrences, after the open ones', () => {
    // This asserted the opposite until the two surfaces were reconciled: skipped
    // occurrences were dropped from Today while the Tasks tab still listed them,
    // so the same day read differently on two screens. They are kept now, and
    // sorted after anything still open — visible as a decision that was made,
    // not as work still waiting.
    useTasksStore.setState({
      tasks: [
        mk({
          id: 'skipped',
          dueDate: '2099-01-01',
          recurrence: 'daily',
          completionLog: [
            { date: today, status: 'skipped', completedAt: `${today}T09:00:00.000Z` },
          ],
        }),
        mk({ id: 'open', dueDate: today }),
      ],
      loaded: true,
    });
    expect(selectDashboardTasks(useTasksStore.getState()).map((t) => t.id)).toEqual([
      'open',
      'skipped',
    ]);
  });

  it('selectDashboardTasks still excludes a missed occurrence from the open work', () => {
    // Missed sits in the same bucket as skipped — handled, not waiting.
    useTasksStore.setState({
      tasks: [
        mk({
          id: 'missed',
          dueDate: today,
          recurrence: 'daily',
          completionLog: [{ date: today, status: 'missed', completedAt: `${today}T09:00:00.000Z` }],
        }),
      ],
      loaded: true,
    });
    expect(selectDueOrOverdue(useTasksStore.getState())).toEqual([]);
    expect(selectDashboardTasks(useTasksStore.getState()).map((t) => t.id)).toEqual(['missed']);
  });

  it('isCompletedToday matches completedAt today and today-completed log entries only', () => {
    const doneStamp = mk({ completed: true, completedAt: `${today}T08:00:00.000Z` });
    const doneLog = mk({
      completionLog: [{ date: today, status: 'completed', completedAt: `${today}T08:00:00.000Z` }],
    });
    const oldDone = mk({ completed: true, completedAt: '2020-01-01T08:00:00.000Z' });
    const skipped = mk({
      completionLog: [{ date: today, status: 'skipped', completedAt: `${today}T08:00:00.000Z` }],
    });
    expect(isCompletedToday(doneStamp)).toBe(true);
    expect(isCompletedToday(doneLog)).toBe(true);
    expect(isCompletedToday(oldDone)).toBe(false);
    expect(isCompletedToday(skipped)).toBe(false);
    expect(isCompletedToday(mk())).toBe(false);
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

  it('toggle on a recurring task due today logs it and rolls to the next occurrence', async () => {
    const today = todayISO();
    const t = mk({ id: 'r1', dueDate: today, recurrence: 'daily' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().toggle('r1');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completed).toBe(false);
    // Today's occurrence is completed, no misses, and the due date advances one day.
    expect(after.completionLog!.find((e) => e.date === today)?.status).toBe('completed');
    expect(after.completionLog!.some((e) => e.status === 'missed')).toBe(false);
    expect(after.dueDate).toBe(addDays(today, 1));
  });

  it('toggle on an overdue recurring task completes the due occurrence, backfills misses, and catches up to today', async () => {
    const today = todayISO();
    const due = addDays(today, -3);
    const t = mk({ id: 'r1b', dueDate: due, recurrence: 'daily' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().toggle('r1b');
    const after = useTasksStore.getState().tasks[0]!;
    // The overdue occurrence itself is completed (logged against its own date,
    // NOT today) — this is the bug fix: no phantom "done today".
    expect(after.completionLog!.find((e) => e.date === due)?.status).toBe('completed');
    // The scheduled days strictly between the due date and today are owned misses.
    expect(after.completionLog!.find((e) => e.date === addDays(today, -2))?.status).toBe('missed');
    expect(after.completionLog!.find((e) => e.date === addDays(today, -1))?.status).toBe('missed');
    // Today is neither missed nor completed — it becomes the new pending due date.
    expect(after.completionLog!.some((e) => e.date === today)).toBe(false);
    expect(after.dueDate).toBe(today);
  });

  it('does not re-present an overdue recurring task that was caught up today', () => {
    // The due date legitimately rolls to today, but having actioned the task
    // today it must read as done for the rest of the day rather than popping
    // straight back into the open list.
    const today = todayISO();
    const due = addDays(today, -1);
    const t = mk({
      id: 'r1c',
      dueDate: today,
      recurrence: 'daily',
      completionLog: [{ date: due, status: 'completed', completedAt: new Date().toISOString() }],
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    expect(isCompletedToday(t)).toBe(true);
    const dash = selectDashboardTasks(useTasksStore.getState());
    expect(dash).toHaveLength(1);
    // Present, but in the "done" bucket rather than as open work.
    expect(selectDueOrOverdue(useTasksStore.getState())).toHaveLength(0);
  });

  it('logOccurrence logs a specific date and rolls forward from it', async () => {
    const t = mk({
      id: 'r2',
      dueDate: '2026-07-08',
      recurrence: 'daily',
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().logOccurrence('r2', '2026-07-20', 'completed');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completionLog).toHaveLength(1);
    expect(after.completionLog![0]!.date).toBe('2026-07-20');
    // Roll forward from 2026-07-20 → next daily is 2026-07-21
    expect(after.dueDate).toBe('2026-07-21');
  });

  it('logOccurrence with skip marks the date and rolls forward', async () => {
    const t = mk({
      id: 'r3',
      dueDate: '2026-07-08',
      recurrence: 'daily',
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().logOccurrence('r3', '2026-07-08', 'skipped');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completionLog![0]!.status).toBe('skipped');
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

describe('tags', () => {
  it('add normalises and de-duplicates tags, dropping an empty list to undefined', async () => {
    await useTasksStore.getState().add({
      title: 'Tagged',
      category: 'personal',
      priority: 'none',
      recurrence: 'none',
      tags: ['#Work', 'work', 'Q3'],
    });
    expect(useTasksStore.getState().tasks[0]!.tags).toEqual(['work', 'q3']);

    await useTasksStore.getState().add({
      title: 'Untagged',
      category: 'personal',
      priority: 'none',
      recurrence: 'none',
      tags: [],
    });
    expect(useTasksStore.getState().tasks[0]!.tags).toBeUndefined();
  });
});

describe('reorder', () => {
  it('assigns dense sortIndex values in the given order', async () => {
    useTasksStore.setState({
      tasks: [mk({ id: 'a' }), mk({ id: 'b' }), mk({ id: 'c' })],
      loaded: true,
    });

    await useTasksStore.getState().reorder(['c', 'a', 'b']);

    const byId = Object.fromEntries(useTasksStore.getState().tasks.map((t) => [t.id, t.sortIndex]));
    expect(byId).toEqual({ c: 0, a: 1, b: 2 });
  });

  it('leaves tasks outside the reordered list untouched', async () => {
    useTasksStore.setState({
      tasks: [mk({ id: 'a' }), mk({ id: 'b' }), mk({ id: 'other', sortIndex: 99 })],
      loaded: true,
    });

    await useTasksStore.getState().reorder(['b', 'a']);

    const tasks = useTasksStore.getState().tasks;
    expect(tasks.find((t) => t.id === 'b')!.sortIndex).toBe(0);
    expect(tasks.find((t) => t.id === 'a')!.sortIndex).toBe(1);
    expect(tasks.find((t) => t.id === 'other')!.sortIndex).toBe(99);
  });

  it('is a no-op when the order is unchanged', async () => {
    useTasksStore.setState({
      tasks: [mk({ id: 'a', sortIndex: 0 }), mk({ id: 'b', sortIndex: 1 })],
      loaded: true,
    });
    const before = useTasksStore.getState().tasks;

    await useTasksStore.getState().reorder(['a', 'b']);

    // Same array reference proves no state churn / no redundant writes.
    expect(useTasksStore.getState().tasks).toBe(before);
  });
});

describe('batch operations', () => {
  it('completeMany completes only still-open tasks', async () => {
    useTasksStore.setState({
      tasks: [
        mk({ id: 'a' }),
        mk({ id: 'b', completed: true, completedAt: '2026-01-01T00:00:00.000Z' }),
        mk({ id: 'c' }),
      ],
      loaded: true,
    });
    await useTasksStore.getState().completeMany(['a', 'b', 'c']);
    const byId = Object.fromEntries(useTasksStore.getState().tasks.map((t) => [t.id, t]));
    expect(byId.a!.completed).toBe(true);
    expect(byId.b!.completed).toBe(true);
    expect(byId.c!.completed).toBe(true);
  });

  it('removeMany deletes all listed tasks in one commit', async () => {
    useTasksStore.setState({
      tasks: [mk({ id: 'a' }), mk({ id: 'b' }), mk({ id: 'c' })],
      loaded: true,
    });
    await useTasksStore.getState().removeMany(['a', 'c']);
    expect(useTasksStore.getState().tasks.map((t) => t.id)).toEqual(['b']);
  });

  it('rescheduleMany sets the due date on all listed tasks only', async () => {
    useTasksStore.setState({
      tasks: [
        mk({ id: 'a', dueDate: '2026-01-01' }),
        mk({ id: 'b' }),
        mk({ id: 'c', dueDate: '2026-02-02' }),
      ],
      loaded: true,
    });
    await useTasksStore.getState().rescheduleMany(['a', 'c'], '2026-05-05');
    const byId = Object.fromEntries(useTasksStore.getState().tasks.map((t) => [t.id, t]));
    expect(byId.a!.dueDate).toBe('2026-05-05');
    expect(byId.c!.dueDate).toBe('2026-05-05');
    expect(byId.b!.dueDate).toBeUndefined();
  });

  it('rescheduleMany with undefined clears the due date', async () => {
    useTasksStore.setState({ tasks: [mk({ id: 'a', dueDate: '2026-01-01' })], loaded: true });
    await useTasksStore.getState().rescheduleMany(['a'], undefined);
    expect(useTasksStore.getState().tasks[0]!.dueDate).toBeUndefined();
  });
});

describe('recurrence anchor', () => {
  it('add captures the day-of-month anchor for a monthly task', async () => {
    useTasksStore.setState({ tasks: [], loaded: true });
    await useTasksStore.getState().add({
      title: 'Rent',
      category: 'personal',
      priority: 'none',
      recurrence: 'monthly',
      dueDate: '2026-01-31',
    });
    expect(useTasksStore.getState().tasks[0]!.recurrenceAnchorDay).toBe(31);
  });

  it('rolls a monthly task forward against the anchor, not the clamped due date', async () => {
    // A Jan-31 task that has already clamped to Feb 28 must roll to Mar 31.
    const t = mk({
      id: 'r-monthly',
      recurrence: 'monthly',
      dueDate: '2026-02-28',
      recurrenceAnchorDay: 31,
    });
    useTasksStore.setState({ tasks: [t], loaded: true });

    await useTasksStore.getState().logOccurrence('r-monthly', '2026-02-28', 'completed');

    expect(useTasksStore.getState().tasks[0]!.dueDate).toBe('2026-03-31');
  });

  it('backfills a missing anchor on the first roll of a legacy task', async () => {
    const t = mk({
      id: 'legacy',
      recurrence: 'monthly',
      dueDate: '2026-01-31',
      recurrenceAnchorDay: undefined,
    });
    useTasksStore.setState({ tasks: [t], loaded: true });

    await useTasksStore.getState().logOccurrence('legacy', '2026-01-31', 'completed');

    const after = useTasksStore.getState().tasks[0]!;
    expect(after.recurrenceAnchorDay).toBe(31);
    expect(after.dueDate).toBe('2026-02-28');
  });
});

describe('per-occurrence overrides', () => {
  it('edits one occurrence without touching the series', async () => {
    const t = mk({ id: 'ov1', dueDate: '2026-07-08', dueTime: '09:00', recurrence: 'daily' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().updateOccurrence('ov1', '2026-07-08', { dueTime: '11:30' });
    const after = useTasksStore.getState().tasks[0]!;
    // The series keeps its own time...
    expect(after.dueTime).toBe('09:00');
    // ...while this one date diverges.
    expect(after.overrides!['2026-07-08']!.dueTime).toBe('11:30');
    expect(resolveOccurrence(after, '2026-07-08').dueTime).toBe('11:30');
    // Any other date still reads the series.
    expect(resolveOccurrence(after, '2026-07-09').dueTime).toBe('09:00');
  });

  it('drops an override that matches the series again', async () => {
    const t = mk({ id: 'ov2', dueDate: '2026-07-08', dueTime: '09:00', recurrence: 'daily' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().updateOccurrence('ov2', '2026-07-08', { dueTime: '11:30' });
    await useTasksStore.getState().updateOccurrence('ov2', '2026-07-08', { dueTime: '09:00' });
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.overrides!['2026-07-08']).toBeUndefined();
  });

  it('editing the series leaves an existing occurrence override in place', async () => {
    const t = mk({ id: 'ov3', dueDate: '2026-07-08', dueTime: '09:00', recurrence: 'daily' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().updateOccurrence('ov3', '2026-07-08', { dueTime: '11:30' });
    await useTasksStore.getState().update('ov3', { dueTime: '07:00' });
    const after = useTasksStore.getState().tasks[0]!;
    expect(resolveOccurrence(after, '2026-07-09').dueTime).toBe('07:00');
    expect(resolveOccurrence(after, '2026-07-08').dueTime).toBe('11:30');
  });
});

describe('clearOccurrence', () => {
  it('unchecks a completed occurrence and rewinds the due date to it', async () => {
    const t = mk({
      id: 'clr1',
      dueDate: '2026-07-09',
      recurrence: 'daily',
      completionLog: [{ date: '2026-07-08', status: 'completed', completedAt: 'x' }],
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().clearOccurrence('clr1', '2026-07-08');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completionLog).toHaveLength(0);
    // Pending again, so the series is owed from that date.
    expect(after.dueDate).toBe('2026-07-08');
  });

  it('leaves a later due date alone when clearing a future occurrence', async () => {
    const t = mk({
      id: 'clr2',
      dueDate: '2026-07-05',
      recurrence: 'daily',
      completionLog: [{ date: '2026-07-20', status: 'completed', completedAt: 'x' }],
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().clearOccurrence('clr2', '2026-07-20');
    expect(useTasksStore.getState().tasks[0]!.dueDate).toBe('2026-07-05');
  });
});
