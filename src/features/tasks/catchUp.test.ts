import { useTasksStore } from '@/store/tasksStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task } from '@/types';
import { isTaskOpenOn } from '@/utils';

import { catchUpWithUndo, planCatchUp } from './catchUp';

// Friday 25 December 2026, two days after the app was last opened.
const TODAY = '2026-12-25';
beforeAll(() => {
  jest.useFakeTimers({ now: new Date(`${TODAY}T10:00:00`), doNotFake: ['nextTick'] });
});
afterAll(() => {
  jest.useRealTimers();
});

function mk(id: string, over: Partial<Task>): Task {
  return {
    id,
    userId: 'local',
    title: id,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...over,
  } as Task;
}

const plan = (...tasks: Task[]) => planCatchUp(tasks, TODAY);
const stored = (id: string) => useTasksStore.getState().tasks.find((t) => t.id === id)!;

const jacket = mk('Return jacket', { dueDate: '2026-12-23' });
const stretch = mk('Stretch', { recurrence: 'daily', dueDate: '2026-12-23' });
const bins = mk('Bins', { recurrence: 'weekly', dueDate: '2026-12-24' });
const rent = mk('Rent', { recurrence: 'monthly', dueDate: '2026-12-24', recurrenceAnchorDay: 24 });

beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
  useUndoStore.getState().dismiss();
});

describe('what Catch up offers to do', () => {
  it('counts tasks by where they land: a daily one is on today', () => {
    expect(plan(jacket, stretch, bins)).toMatchObject({
      asks: 'Move 2 to today and skip 1 until next time?',
      did: 'Moved 2 to today, skipped 1',
    });
  });

  it('names the task, and the day, when there is one', () => {
    expect(plan(jacket)).toMatchObject({
      asks: 'Move it to today?',
      did: 'Moved “Return jacket” to today',
    });
    expect(plan(bins)!.asks).toBe('Skip it until Thursday?');
  });

  it('says how many when some stay overdue', () => {
    expect(plan(jacket, stretch, rent)).toMatchObject({
      ids: ['Return jacket', 'Stretch'],
      asks: 'Move 2 to today?',
      did: 'Moved 2 tasks to today',
    });
    expect(plan(jacket, rent)!.asks).toBe('Move 1 to today?');
  });

  it('has nothing to offer when every one of them would stay', () => {
    expect(plan(rent)).toBeNull();
    expect(plan()).toBeNull();
  });
});

describe('catching up', () => {
  const run = (...tasks: Task[]) => {
    useTasksStore.setState({ tasks });
    return catchUpWithUndo(plan(...tasks)!);
  };

  it('moves a one-off to today, and counts it as a move', async () => {
    await run(jacket);
    expect(stored('Return jacket')).toMatchObject({
      dueDate: TODAY,
      moves: [{ field: 'due', from: '2026-12-23', to: TODAY }],
    });
  });

  it('brings a daily task to today, still to do, and keeps what passed', async () => {
    await run(stretch);
    const task = stored('Stretch');
    expect(task.dueDate).toBe(TODAY);
    expect(isTaskOpenOn(task, TODAY)).toBe(true);
    expect(task.completionLog!.map((e) => [e.date, e.status])).toEqual([
      ['2026-12-23', 'skipped'],
      ['2026-12-24', 'missed'],
    ]);
  });

  it('keeps a weekly task on its own weekday', async () => {
    await run(bins);
    expect(stored('Bins').dueDate).toBe('2026-12-31');
  });

  it('moves a repeat counted from when it was done: it is still owed', async () => {
    await run(
      mk('Water plants', {
        recurrence: 'weekly',
        dueDate: '2026-12-22',
        recurrenceRule: { freq: 'week', every: 1, start: '2026-12-15', fromDone: true },
      }),
    );
    expect(stored('Water plants').dueDate).toBe(TODAY);
    expect(stored('Water plants').completionLog ?? []).toEqual([]);
  });

  it.each([
    ['monthly', mk('x', { recurrence: 'monthly', dueDate: '2026-12-24' })],
    ['yearly', mk('x', { recurrence: 'yearly', dueDate: '2026-12-24' })],
    ['every two weeks', mk('x', { recurrence: 'biweekly', dueDate: '2026-12-24' })],
    [
      'on its last day',
      mk('x', {
        recurrence: 'daily',
        dueDate: '2026-12-24',
        recurrenceRule: { freq: 'day', every: 1, start: '2026-12-01', until: '2026-12-24' },
      }),
    ],
    ['due today', mk('x', { dueDate: TODAY })],
    ['done', mk('x', { dueDate: '2026-12-24', completed: true })],
  ])('leaves a task alone that is %s', async (_, task) => {
    expect(plan(task)).toBeNull();
    useTasksStore.setState({ tasks: [task] });
    await useTasksStore.getState().catchUpMany(['x']);
    expect(stored('x')).toEqual(task);
  });

  it('brings a daily task left for months to today in one go', async () => {
    await run(mk('Journal', { recurrence: 'daily', dueDate: '2026-07-01' }));
    expect(stored('Journal').dueDate).toBe(TODAY);
  });

  it('puts every task back on Undo, offered for ten seconds', async () => {
    const before = [jacket, stretch, bins];
    await run(...before);
    jest.advanceTimersByTime(9_000);
    expect(useUndoStore.getState().entry?.message).toBe('Moved 2 to today, skipped 1');
    useUndoStore.getState().undo();
    await Promise.resolve();
    for (const task of before) {
      const now = stored(task.id);
      expect(now.dueDate).toBe(task.dueDate);
      expect(now.completionLog ?? []).toEqual([]);
      expect(now.moves ?? []).toEqual([]);
    }
  });
});
