import type { NewTaskInput } from '@/store/tasksStore';
import type { TaskOverride } from '@/types';

/**
 * How an edit to a repeating task splits between one occurrence and the
 * series. Pure, so the composer's save stays a matter of choosing a scope.
 */

/** The fields one occurrence may differ on — `TaskOverride`'s keys. */
const OCCURRENCE_FIELDS = [
  'title',
  'description',
  'dueTime',
  'estimateMinutes',
  'priority',
  'category',
] as const satisfies readonly (keyof TaskOverride)[];

type Field = keyof NewTaskInput;

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export interface TaskEditPatches {
  /** Every field the form changed, with its new value. */
  changed: Partial<NewTaskInput>;
  /** The changed fields an occurrence can carry. */
  occurrence: TaskOverride;
  /** The changed fields only the series can carry: its date, repeat, tags and
   *  reminder. */
  seriesOnly: Partial<NewTaskInput>;
}

/**
 * What an edit changed, measured against what the form opened with.
 *
 * Only the changes, never the whole form: the form opens on the occurrence you
 * tapped, override and all, and writing every field to the series copied that
 * one day's exception — a title changed for Thursday — onto every occurrence
 * when you only meant to move the time for all of them.
 */
export function taskEditPatches(opened: NewTaskInput, saved: NewTaskInput): TaskEditPatches {
  const changed: Partial<NewTaskInput> = {};
  for (const key of Object.keys(saved) as Field[]) {
    if (!same(opened[key], saved[key])) (changed as Record<string, unknown>)[key] = saved[key];
  }
  const occurrence: TaskOverride = {};
  const seriesOnly: Partial<NewTaskInput> = {};
  for (const [key, value] of Object.entries(changed)) {
    if ((OCCURRENCE_FIELDS as readonly string[]).includes(key)) {
      (occurrence as Record<string, unknown>)[key] = value;
    } else {
      (seriesOnly as Record<string, unknown>)[key] = value;
    }
  }
  return { changed, occurrence, seriesOnly };
}
