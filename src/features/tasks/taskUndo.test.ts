import { useTasksStore } from '@/store/tasksStore';
import { useUndoStore } from '@/store/undoStore';
import type { Task } from '@/types';
import { addDays, todayISO } from '@/utils';

import { changeTasksWithUndo, deleteTasksWithUndo } from './taskUndo';

function mk(over: Partial<Task> = {}): Task {
  const now = new Date().toISOString();
  return {
    id: 't',
    userId: 'local',
    title: 'Task',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...over,
  } as Task;
}

beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
  useUndoStore.getState().dismiss();
});

describe('one undo model for tasks', () => {
  it('deletes at once, and Undo puts every task back', async () => {
    useTasksStore.setState({ tasks: [mk({ id: 'a' }), mk({ id: 'b' }), mk({ id: 'c' })] });
    deleteTasksWithUndo(['a', 'b']);
    expect(useTasksStore.getState().tasks.map((t) => t.id)).toEqual(['c']);
    expect(useUndoStore.getState().entry?.message).toBe('Deleted 2 tasks');
    useUndoStore.getState().undo();
    await Promise.resolve();
    expect(
      useTasksStore
        .getState()
        .tasks.map((t) => t.id)
        .sort(),
    ).toEqual(['a', 'b', 'c']);
  });

  it('puts back the stored task, never a row’s occurrence view of it', async () => {
    const series = mk({
      id: 'gym',
      title: 'Gym',
      recurrence: 'daily',
      dueDate: todayISO(),
      overrides: { [todayISO()]: { title: 'Gym (moved)' } },
    });
    useTasksStore.setState({ tasks: [series] });
    deleteTasksWithUndo(['gym']);
    useUndoStore.getState().undo();
    await Promise.resolve();
    expect(useTasksStore.getState().tasks[0]!.title).toBe('Gym');
  });

  it('undoes a change of day — here, a reschedule — exactly', async () => {
    const due = addDays(todayISO(), 1);
    useTasksStore.setState({ tasks: [mk({ id: 'm', dueDate: due })] });
    await changeTasksWithUndo(['m'], 'Moved', () =>
      useTasksStore.getState().reschedule('m', addDays(todayISO(), 7)),
    );
    expect(useTasksStore.getState().tasks[0]!.dueDate).toBe(addDays(todayISO(), 7));
    useUndoStore.getState().undo();
    await Promise.resolve();
    expect(useTasksStore.getState().tasks[0]!.dueDate).toBe(due);
  });

  it('offers Undo at once, not when the server answers', () => {
    useTasksStore.setState({ tasks: [mk({ id: 'slow' })] });
    void changeTasksWithUndo(['slow'], 'Done “Task”', () => {
      void useTasksStore.getState().toggle('slow');
      return new Promise(() => {});
    });
    expect(useTasksStore.getState().tasks[0]!.completed).toBe(true);
    expect(useUndoStore.getState().entry?.message).toBe('Done “Task”');
    useUndoStore.getState().undo();
    expect(useTasksStore.getState().tasks[0]!.completed).toBe(false);
  });
});
