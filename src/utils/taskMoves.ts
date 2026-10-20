import type { ISODateString, Task, TaskMove } from '@/types';

import { addDays, formatDate } from './date';
import { isRecurring } from './recurrence';

/** Moved this many times, a task says so on its row and is Slipping. */
export const SLIPPING_MOVES = 3;
/** Overdue for longer than this many days, a task is Slipping. */
export const SLIPPING_OVERDUE_DAYS = 7;

/**
 * The moves an edit makes (migration 0066), appended to the task's, or
 * undefined when it makes none. A move is a one-off's due date or plan going
 * from one day to another, or taken off. Not a move: a first date, parking it
 * in Someday (a decision, not a slip), a done task's dates, a repeat's schedule
 * — and an edit that sets `moves` itself, as an undo does.
 *
 * A task rescheduled four times used to look exactly like one never moved.
 */
export function movesAfter(
  current: Task,
  patch: Partial<Task>,
  at: string,
): TaskMove[] | undefined {
  if ('moves' in patch || patch.someday || current.completed) return undefined;
  if (isRecurring(current.recurrence) || (patch.recurrence && isRecurring(patch.recurrence))) {
    return undefined;
  }
  const added: TaskMove[] = [];
  if ('dueDate' in patch && current.dueDate && patch.dueDate !== current.dueDate) {
    added.push({
      field: 'due',
      from: current.dueDate,
      ...(patch.dueDate && { to: patch.dueDate }),
      at,
    });
  }
  if ('plannedOn' in patch && current.plannedOn && patch.plannedOn !== current.plannedOn) {
    added.push({
      field: 'planned',
      from: current.plannedOn,
      ...(patch.plannedOn && { to: patch.plannedOn }),
      at,
    });
  }
  return added.length > 0 ? [...(current.moves ?? []), ...added] : undefined;
}

/** "Moved 4× · first due Oct 2" — its first date, due if it ever had one moved. */
export function movesLabel(task: Task): string | undefined {
  const moves = task.moves ?? [];
  if (moves.length === 0) return undefined;
  const firstDue = moves.find((m) => m.field === 'due');
  const first = firstDue ?? moves[0]!;
  return `Moved ${moves.length}× · first ${first.field === 'due' ? 'due' : 'planned'} ${formatDate(first.from)}`;
}

/**
 * Slipping: an open one-off moved `SLIPPING_MOVES` times or more, or overdue
 * for over `SLIPPING_OVERDUE_DAYS`. Not one parked, nor one planned for today —
 * that's already decided.
 */
export function isSlipping(task: Task, today: ISODateString): boolean {
  if (task.completed || task.someday || isRecurring(task.recurrence)) return false;
  if (task.plannedOn === today) return false;
  const moved = (task.moves?.length ?? 0) >= SLIPPING_MOVES;
  const longOverdue = !!task.dueDate && task.dueDate < addDays(today, -SLIPPING_OVERDUE_DAYS);
  return moved || longOverdue;
}

/** The Slipping tasks, most moved first, then longest overdue. */
export function slippingTasks(tasks: Task[], today: ISODateString): Task[] {
  return tasks
    .filter((t) => isSlipping(t, today))
    .sort(
      (a, b) =>
        (b.moves?.length ?? 0) - (a.moves?.length ?? 0) ||
        (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
    );
}
