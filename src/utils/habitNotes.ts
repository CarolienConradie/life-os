import type { Habit, ISODateString } from '@/types';

/**
 * A note on a day of a habit (migration 0057) — "ten minutes, on the train",
 * "skipped the last set, knee". One a day, kept as written, trimmed of the
 * space around it and no longer than `NOTE_MAX`.
 *
 * Free text, so it stays with the person: the detail screen, History and their
 * own CSV read it; the research export never does.
 */

export const NOTE_MAX = 500;

export function noteOn(habit: Pick<Habit, 'notes'>, date: ISODateString): string {
  return habit.notes?.[date] ?? '';
}

/** The patch that sets `date`'s note, or removes it when `text` is blank. */
export function withNote(
  habit: Pick<Habit, 'notes'>,
  date: ISODateString,
  text: string,
): Pick<Habit, 'notes'> {
  const rest = { ...habit.notes };
  delete rest[date];
  const clean = text.trim().slice(0, NOTE_MAX);
  return { notes: clean ? { ...rest, [date]: clean } : rest };
}

/** The latest notes, newest first, up to `today`. */
export function recentNotes(
  habit: Pick<Habit, 'notes'>,
  limit: number,
  today: ISODateString,
): { date: ISODateString; text: string }[] {
  return Object.entries(habit.notes ?? {})
    .filter(([date]) => date <= today)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, limit)
    .map(([date, text]) => ({ date, text }));
}
