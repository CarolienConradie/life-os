import { useTasksStore } from '@/store/tasksStore';
import type { ISODateString, Task } from '@/types';
import { catchUpPatch, dayInWords } from '@/utils';

import { changeTasksWithUndo, taskCount } from './taskUndo';

/** Longer than a single tick's: this changes a whole list, and takes reading. */
const UNDO_MS = 10_000;

interface CatchUp {
  /** The tasks it changes; the rest stay overdue. */
  ids: string[];
  /** What it would do, asked beside the button. */
  asks: string;
  /** What it did, for the Undo message. */
  did: string;
}

/**
 * What Catch up would do with the overdue tasks, or null when it would leave
 * every one of them where it is (see `catchUpPatch`).
 *
 * Counted by where each lands, not by its kind: a daily task skipped up to
 * today is on today's list, as a one-off moved there is.
 */
export function planCatchUp(overdue: Task[], today: ISODateString): CatchUp | null {
  const now = new Date().toISOString();
  const moves = overdue.flatMap((task) => {
    const patch = catchUpPatch(task, today, now);
    return patch ? [{ task, to: patch.dueDate }] : [];
  });
  if (moves.length === 0) return null;

  const ids = moves.map((m) => m.task.id);
  const later = moves.filter((m) => m.to > today).length;
  const onToday = moves.length - later;

  const [only] = moves;
  if (moves.length === 1 && only) {
    const it = overdue.length === 1 ? 'it' : '1';
    const when = dayInWords(only.to);
    return later > 0
      ? {
          ids,
          asks: `Skip ${it} until ${when}?`,
          did: `Skipped “${only.task.title}” until ${when}`,
        }
      : { ids, asks: `Move ${it} to today?`, did: `Moved “${only.task.title}” to today` };
  }
  if (onToday > 0 && later > 0) {
    return {
      ids,
      asks: `Move ${onToday} to today and skip ${later} until next time?`,
      did: `Moved ${onToday} to today, skipped ${later}`,
    };
  }
  const them = moves.length === overdue.length ? 'them' : moves.length;
  return later > 0
    ? { ids, asks: `Skip ${them} until next time?`, did: `Skipped ${taskCount(later)}` }
    : { ids, asks: `Move ${them} to today?`, did: `Moved ${taskCount(onToday)} to today` };
}

/** Do it, and offer to put every task back. */
export function catchUpWithUndo({ ids, did }: CatchUp): Promise<void> {
  return changeTasksWithUndo(ids, did, () => useTasksStore.getState().catchUpMany(ids), UNDO_MS);
}
