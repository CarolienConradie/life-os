import type { Task } from '@/types';
import { addDays, setAsideEntryOn, todayISO } from '@/utils';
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
        mk({
          id: 'done',
          dueDate: today,
          completed: true,
          completedAt: new Date(`${today}T09:00:00`).toISOString(),
        }),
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
            {
              date: today,
              status: 'completed',
              completedAt: new Date(`${today}T09:00:00`).toISOString(),
            },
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
            {
              date: today,
              status: 'skipped',
              completedAt: new Date(`${today}T09:00:00`).toISOString(),
            },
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
          completionLog: [
            {
              date: today,
              status: 'missed',
              completedAt: new Date(`${today}T09:00:00`).toISOString(),
            },
          ],
        }),
      ],
      loaded: true,
    });
    expect(selectDueOrOverdue(useTasksStore.getState())).toEqual([]);
    expect(selectDashboardTasks(useTasksStore.getState()).map((t) => t.id)).toEqual(['missed']);
  });

  it('isCompletedToday matches completedAt today and today-completed log entries only', () => {
    const doneStamp = mk({
      completed: true,
      completedAt: new Date(`${today}T08:00:00`).toISOString(),
    });
    const doneLog = mk({
      completionLog: [
        {
          date: today,
          status: 'completed',
          completedAt: new Date(`${today}T08:00:00`).toISOString(),
        },
      ],
    });
    const oldDone = mk({ completed: true, completedAt: '2020-01-01T08:00:00.000Z' });
    const skipped = mk({
      completionLog: [
        {
          date: today,
          status: 'skipped',
          completedAt: new Date(`${today}T08:00:00`).toISOString(),
        },
      ],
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

  it('re-presents today’s occurrence after an overdue one was caught up', () => {
    // Yesterday's occurrence was ticked this morning: that counts for yesterday
    // (which is where history and the Completed list file it), and the roll
    // lands the series on today. Today's occurrence is a separate day's work
    // that nobody has decided anything about, so it is still owed.
    const today = todayISO();
    const due = addDays(today, -1);
    const t = mk({
      id: 'r1c',
      dueDate: today,
      recurrence: 'daily',
      completionLog: [{ date: due, status: 'completed', completedAt: new Date().toISOString() }],
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    expect(isCompletedToday(t)).toBe(false);
    expect(selectDueOrOverdue(useTasksStore.getState())).toHaveLength(1);
  });

  it('does not re-present a task whose own occurrence for today is done', () => {
    // The guard that still matters: completing *today's* occurrence rolls the
    // due date to tomorrow, and nothing about that puts it back in today's row.
    const today = todayISO();
    const t = mk({
      id: 'r1d',
      dueDate: addDays(today, 1),
      recurrence: 'daily',
      completionLog: [{ date: today, status: 'completed', completedAt: new Date().toISOString() }],
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    expect(isCompletedToday(t)).toBe(true);
    expect(selectDashboardTasks(useTasksStore.getState())).toHaveLength(1);
    expect(selectDueOrOverdue(useTasksStore.getState())).toHaveLength(0);
  });

  it('logOccurrence on the occurrence owed rolls forward from it', async () => {
    // Dated relative to today: an occurrence in the future rolls exactly one
    // period, because there is no elapsed time to reconcile. (Hard-coded dates
    // here used to encode a fixed 2026-07 window, which silently became a
    // *past* window and started exercising the catch-up path instead.)
    const at = addDays(todayISO(), 1);
    const t = mk({ id: 'r2', dueDate: at, recurrence: 'daily' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().logOccurrence('r2', at, 'completed');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completionLog).toHaveLength(1);
    expect(after.completionLog![0]!.date).toBe(at);
    expect(after.dueDate).toBe(addDays(at, 1));
  });

  it('logOccurrence with skip marks the date and rolls forward', async () => {
    const t = mk({ id: 'r3', dueDate: todayISO(), recurrence: 'daily' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().logOccurrence('r3', todayISO(), 'skipped');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completionLog![0]!.status).toBe('skipped');
    expect(after.dueDate).toBe(addDays(todayISO(), 1));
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

describe('finishing a repeating task after skipping yesterday’s', () => {
  // The morning of 14 Oct, as it happened: yesterday's occurrence skipped at
  // 08:00, which rolled the daily task onto today; today's ticked at lunch.
  const today = todayISO();
  const yesterday = addDays(today, -1);
  function skippedThenDone(): Task {
    const morning = new Date();
    morning.setHours(8, 0, 0, 0);
    const lunch = new Date();
    lunch.setHours(12, 0, 0, 0);
    return mk({
      id: 'cortex',
      dueDate: addDays(today, 1),
      recurrence: 'daily',
      completionLog: [
        { date: yesterday, status: 'skipped', completedAt: morning.toISOString() },
        { date: today, status: 'completed', completedAt: lunch.toISOString() },
      ],
    });
  }

  it('lists it as done, not as skipped', () => {
    useTasksStore.setState({ tasks: [skippedThenDone()], loaded: true });
    const [shown] = selectDashboardTasks(useTasksStore.getState());
    expect(isCompletedToday(shown!)).toBe(true);
    expect(setAsideEntryOn(shown!, today)).toBeUndefined();
  });

  it('un-ticks today’s when the ticked box is tapped, rather than doing tomorrow’s', async () => {
    useTasksStore.setState({ tasks: [skippedThenDone()], loaded: true });
    await useTasksStore.getState().toggle('cortex');
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completionLog!.some((e) => e.date === addDays(today, 1))).toBe(false);
    expect(after.completionLog!.some((e) => e.date === today)).toBe(false);
    expect(after.dueDate).toBe(today);
    // Yesterday's skip is a separate day's decision and stays.
    expect(after.completionLog!.find((e) => e.date === yesterday)?.status).toBe('skipped');
  });

  it('is left alone by a batch complete', async () => {
    useTasksStore.setState({ tasks: [skippedThenDone()], loaded: true });
    await useTasksStore.getState().completeMany(['cortex']);
    expect(useTasksStore.getState().tasks[0]!.completionLog).toHaveLength(2);
  });
});

describe('a repeating task with days ticked ahead by mistake', () => {
  it('unchecks in one tap, every day it ticked ahead today with it', async () => {
    // Brain Cortex on the morning of 15 Oct: the old tap on a ticked row ticked
    // the next day instead of un-ticking, five times over.
    // Today was ticked first, then each tap ticked the next day and rolled the
    // due date on past it.
    const today = todayISO();
    const now = new Date().toISOString();
    const t = mk({
      id: 'cortex2',
      recurrence: 'daily',
      dueDate: addDays(today, 6),
      completionLog: [
        { date: addDays(today, -1), status: 'completed', completedAt: now },
        ...[0, 1, 2, 3, 4, 5].map((n) => ({
          date: addDays(today, n),
          status: 'completed' as const,
          completedAt: now,
        })),
      ],
    });
    useTasksStore.setState({ tasks: [t], loaded: true });
    expect(isCompletedToday(t)).toBe(true);
    await useTasksStore.getState().toggle('cortex2');
    const after = useTasksStore.getState().tasks[0]!;
    expect(isCompletedToday(after)).toBe(false);
    expect(after.completionLog!.map((e) => e.date)).toEqual([addDays(today, -1)]);
    expect(after.dueDate).toBe(today);
    expect(selectDueOrOverdue(useTasksStore.getState()).map((x) => x.id)).toEqual(['cortex2']);
  });
});

describe('deciding a later occurrence while an earlier one is still owed', () => {
  // Monday 19 October 2026: a daily task due today, and Thursday decided from
  // Upcoming. Pinned, because "today" is the point of every assertion here.
  const MON = '2026-10-19';
  const THU = '2026-10-22';
  beforeAll(() => {
    jest.useFakeTimers({
      now: new Date(`${MON}T10:00:00`),
      doNotFake: ['nextTick', 'setImmediate'],
    });
  });
  afterAll(() => {
    jest.useRealTimers();
  });

  const daily = () => mk({ id: 'lang', recurrence: 'daily', dueDate: MON });

  it.each(['skipped', 'completed'] as const)(
    'keeps today owed when Thursday is %s ahead',
    async (status) => {
      useTasksStore.setState({ tasks: [daily()], loaded: true });
      await useTasksStore.getState().logOccurrence('lang', THU, status);
      const after = useTasksStore.getState().tasks[0]!;
      // Thursday is recorded on its own day; nothing in between is touched.
      expect(after.completionLog!.map((e) => [e.date, e.status])).toEqual([[THU, status]]);
      expect(after.dueDate).toBe(MON);
      expect(selectDueOrOverdue(useTasksStore.getState()).map((t) => t.id)).toEqual(['lang']);
      // And it is not read as done today: today's own work hasn't been done.
      expect(isCompletedToday(after)).toBe(false);
    },
  );

  it('steps over the decided day when the series reaches it', async () => {
    useTasksStore.setState({ tasks: [daily()], loaded: true });
    await useTasksStore.getState().logOccurrence('lang', THU, 'skipped');
    // Done each day up to Wednesday, the way the days actually go.
    for (const day of ['2026-10-19', '2026-10-20', '2026-10-21']) {
      jest.setSystemTime(new Date(`${day}T10:00:00`));
      await useTasksStore.getState().toggle('lang');
    }
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.dueDate).toBe('2026-10-23');
    expect(after.completionLog!.find((e) => e.date === THU)?.status).toBe('skipped');
    jest.setSystemTime(new Date(`${MON}T10:00:00`));
  });

  it('clearing a day decided ahead leaves the series where it was', async () => {
    useTasksStore.setState({ tasks: [daily()], loaded: true });
    await useTasksStore.getState().logOccurrence('lang', THU, 'skipped');
    await useTasksStore.getState().clearOccurrence('lang', THU);
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completionLog ?? []).toEqual([]);
    expect(after.dueDate).toBe(MON);
  });
});

describe('catching up a weekly task two weeks behind', () => {
  it('does not file the roll’s missed week as set aside today', async () => {
    const today = todayISO();
    const due = addDays(today, -8);
    const t = mk({ id: 'plants', dueDate: due, recurrence: 'weekly' });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore.getState().toggle('plants');
    const after = useTasksStore.getState().tasks[0]!;
    // The week in between was written as missed, timestamped now...
    expect(after.completionLog!.find((e) => e.date === addDays(due, 7))?.status).toBe('missed');
    // ...but nobody decided anything today: it is not on today's list as skipped.
    expect(setAsideEntryOn(after, today)).toBeUndefined();
    expect(selectDashboardTasks(useTasksStore.getState())).toHaveLength(0);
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
    // A 31st-of-the-month task sitting on a clamped February date. Actioning it
    // must land on a 31st (or that month's last day), never keep deriving from
    // the clamped 28th — which is the drift this anchor exists to prevent.
    const t = mk({
      id: 'r-monthly',
      recurrence: 'monthly',
      dueDate: '2026-02-28',
      recurrenceAnchorDay: 31,
    });
    useTasksStore.setState({ tasks: [t], loaded: true });

    await useTasksStore.getState().logOccurrence('r-monthly', '2026-02-28', 'completed');

    // Catches up to the present rather than stopping at March, and the day it
    // lands on is the anchor's, not the clamped one's.
    const due = useTasksStore.getState().tasks[0]!.dueDate!;
    expect(due >= todayISO()).toBe(true);
    const day = Number(due.slice(8, 10));
    const lastOfMonth = new Date(Number(due.slice(0, 4)), Number(due.slice(5, 7)), 0).getDate();
    expect(day).toBe(Math.min(31, lastOfMonth));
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
    // The anchor is what matters here; where the catch-up lands is covered above.
    expect(after.dueDate! >= todayISO()).toBe(true);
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

describe('skipping a repeating task that has fallen behind', () => {
  /** A daily task whose due date is `daysBack` days in the past. */
  function overdueDaily(daysBack: number): Task {
    return mk({
      id: 'daily-1',
      title: 'Language practice',
      recurrence: 'daily',
      dueDate: addDays(todayISO(), -daysBack),
    });
  }

  it('brings the task current instead of advancing one day at a time', async () => {
    // Due three days ago; skipped now. The user's expectation — and what
    // completing the same task already does — is "not this time, move on",
    // not "move on by exactly one day and stay overdue".
    const task = overdueDaily(3);
    useTasksStore.setState({ tasks: [task], loaded: true });

    await useTasksStore.getState().logOccurrence(task.id, task.dueDate!, 'skipped');

    const after = useTasksStore.getState().tasks[0]!;
    expect(after.dueDate).toBe(todayISO());
    expect(after.dueDate! < todayISO()).toBe(false);
  });

  it('records the days that passed unlogged as missed, not as nothing', async () => {
    const task = overdueDaily(3);
    useTasksStore.setState({ tasks: [task], loaded: true });

    await useTasksStore.getState().logOccurrence(task.id, task.dueDate!, 'skipped');

    const log = useTasksStore.getState().tasks[0]!.completionLog ?? [];
    expect(log.find((e) => e.date === addDays(todayISO(), -3))?.status).toBe('skipped');
    // The two days between the skipped occurrence and today went by without a
    // decision. That is a miss, and the history should say so.
    expect(log.find((e) => e.date === addDays(todayISO(), -2))?.status).toBe('missed');
    expect(log.find((e) => e.date === addDays(todayISO(), -1))?.status).toBe('missed');
    // Today is still pending — it has not happened yet.
    expect(log.find((e) => e.date === todayISO())).toBeUndefined();
  });

  it('leaves a task skipped on its own due date alone', async () => {
    const task = mk({ id: 'daily-2', recurrence: 'daily', dueDate: todayISO() });
    useTasksStore.setState({ tasks: [task], loaded: true });

    await useTasksStore.getState().logOccurrence(task.id, todayISO(), 'skipped');

    expect(useTasksStore.getState().tasks[0]!.dueDate).toBe(addDays(todayISO(), 1));
  });

  it('does not drag a future occurrence backwards', async () => {
    // Skipping next week's occurrence from Upcoming must not re-date the series
    // to today; the skip is about that day, not about now.
    const task = mk({ id: 'weekly-1', recurrence: 'weekly', dueDate: addDays(todayISO(), 7) });
    useTasksStore.setState({ tasks: [task], loaded: true });

    await useTasksStore.getState().logOccurrence(task.id, addDays(todayISO(), 7), 'skipped');

    expect(useTasksStore.getState().tasks[0]!.dueDate).toBe(addDays(todayISO(), 14));
  });
});

describe('a skip’s reason, and putting a day back', () => {
  it('keeps the reason on a skip, and only on a skip', async () => {
    const t = mk({ id: 'rs', recurrence: 'daily', dueDate: todayISO() });
    useTasksStore.setState({ tasks: [t], loaded: true });
    await useTasksStore
      .getState()
      .logOccurrence('rs', todayISO(), 'skipped', 'Late night', 'no_time');
    const entry = useTasksStore.getState().tasks[0]!.completionLog![0]!;
    expect(entry).toMatchObject({ status: 'skipped', reason: 'no_time', note: 'Late night' });

    const u = mk({ id: 'rc', recurrence: 'daily', dueDate: todayISO() });
    useTasksStore.setState({ tasks: [u], loaded: true });
    await useTasksStore.getState().logOccurrence('rc', todayISO(), 'completed', undefined, 'ill');
    expect(useTasksStore.getState().tasks[0]!.completionLog![0]!.reason).toBeUndefined();
  });

  it('revert puts back the log and due date a skip changed, and nothing else', async () => {
    const before = mk({
      id: 'rv',
      title: 'Before',
      recurrence: 'daily',
      dueDate: addDays(todayISO(), -2),
    });
    useTasksStore.setState({ tasks: [before], loaded: true });
    await useTasksStore.getState().logOccurrence('rv', before.dueDate!, 'skipped');
    await useTasksStore.getState().update('rv', { title: 'Renamed meanwhile' });
    await useTasksStore.getState().revert(before);
    const after = useTasksStore.getState().tasks[0]!;
    expect(after.completionLog ?? []).toEqual([]);
    expect(after.dueDate).toBe(before.dueDate);
    expect(after.title).toBe('Renamed meanwhile');
  });
});
