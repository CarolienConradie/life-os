import { useTasksStore } from '@/store/tasksStore';
import { DAY_UNDO_ICON, useUndoStore } from '@/store/undoStore';
import type { Task, TaskReminder } from '@/types';
import { withSnooze } from '@/utils';

/**
 * One undo model for tasks: act at once, then offer Undo in the toast, the
 * way the Dashboard, routines and habits already do. The Tasks tab asked
 * "This can't be undone" before a delete, and offered nothing at all after a
 * batch complete, a reschedule or a skip.
 *
 * Every snapshot is the stored task, never a row's occurrence view of it, so
 * an undo can't write one day's override into the series.
 */

const stored = (ids: string[]): Task[] => {
  const want = new Set(ids);
  return useTasksStore.getState().tasks.filter((t) => want.has(t.id));
};

/** "1 task", "3 tasks". */
export const taskCount = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`;

/** Delete tasks now; the toast puts them back. */
export function deleteTasksWithUndo(ids: string[]): void {
  const removed = stored(ids);
  if (removed.length === 0) return;
  const store = useTasksStore.getState();
  if (removed.length === 1) void store.remove(removed[0]!.id);
  else void store.removeMany(removed.map((t) => t.id));
  useUndoStore
    .getState()
    .push(
      removed.length === 1
        ? `Deleted “${removed[0]!.title}”`
        : `Deleted ${taskCount(removed.length)}`,
      () => {
        for (const task of removed) void useTasksStore.getState().restore(task);
      },
    );
}

/**
 * Change tasks' day (tick, skip, move) through `act`, and offer to put each
 * back exactly as it was before.
 *
 * Offered as soon as `act` has begun. Every change is made on this device
 * before `act` first waits, and what it then waits for is the server: on a slow
 * connection the offer came long after the row had gone.
 */
export async function changeTasksWithUndo(
  ids: string[],
  message: string,
  act: () => Promise<void>,
  /** How long Undo is offered; the toast's own five seconds when left out. */
  timeoutMs?: number,
): Promise<void> {
  const before = stored(ids);
  const saving = act();
  if (before.length > 0) {
    useUndoStore.getState().push(
      message,
      () => {
        for (const task of before) void useTasksStore.getState().revert(task);
      },
      timeoutMs,
      DAY_UNDO_ICON,
    );
  }
  await saving;
}

/** Take a step out into a task of its own; the toast puts it back as a step. */
export async function stepToTaskWithUndo(id: string, stepId: string): Promise<void> {
  const [before] = stored([id]);
  const step = before?.steps?.find((s) => s.id === stepId);
  if (!before || !step) return;
  const created = await useTasksStore.getState().stepToTask(id, stepId);
  if (!created) return;
  useUndoStore.getState().push(
    `Made “${step.title}” a task of its own`,
    () => {
      const store = useTasksStore.getState();
      void store.remove(created.id);
      void store.update(id, { steps: before.steps });
    },
    undefined,
    // Nothing was deleted, so not the bin.
    'arrow-redo-outline',
  );
}

/** Remind about a task again, once, at `at` (0068); the toast takes it back. */
export async function snoozeWithUndo(id: string, at: Date, said: string): Promise<void> {
  const [before] = stored([id]);
  if (!before) return;
  await useTasksStore
    .getState()
    .update(id, { reminders: withSnooze(before, at, new Date()) as TaskReminder[] });
  useUndoStore
    .getState()
    .push(
      said,
      () => void useTasksStore.getState().update(id, { reminders: before.reminders }),
      undefined,
      'alarm-outline',
    );
}
