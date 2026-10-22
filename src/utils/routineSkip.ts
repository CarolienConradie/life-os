import { isSkipReason } from '@/constants/skipReasons.ts';
import type { ISODateString, Routine, RoutineSkipNote } from '@/types';

/**
 * Why a routine was skipped (migration 0064): the habits' closed list, and a
 * note — optional, and only for a day it was skipped. A skip with no entry was
 * one nobody gave a reason for, which is not the same as "other".
 */

export const SKIP_NOTE_MAX = 280;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A stored list read back: entries that aren't a dated reason or note are
 *  dropped rather than trusted. */
export function parseSkipLog(value: unknown): RoutineSkipNote[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const log = value.flatMap((v): RoutineSkipNote[] => {
    if (!v || typeof v !== 'object') return [];
    const o = v as Record<string, unknown>;
    if (typeof o.date !== 'string' || !ISO_DATE.test(o.date)) return [];
    const reason = isSkipReason(o.reason) ? o.reason : undefined;
    const note = typeof o.note === 'string' && o.note.trim() ? o.note.trim() : undefined;
    if (!reason && !note) return [];
    return [
      {
        date: o.date,
        ...(reason && { reason }),
        ...(note && { note: note.slice(0, SKIP_NOTE_MAX) }),
      },
    ];
  });
  return log.length > 0 ? log : undefined;
}

/** Why it was skipped on `date`, if anyone said. */
export function skipNoteOn(routine: Routine, date: ISODateString): RoutineSkipNote | undefined {
  return routine.skipLog?.find((e) => e.date === date);
}

/** The log with `date`'s reason set — or taken out, when there is neither a
 *  reason nor a note left to keep. */
export function withSkipNote(
  log: RoutineSkipNote[] | undefined,
  date: ISODateString,
  why: { reason?: RoutineSkipNote['reason']; note?: string },
): RoutineSkipNote[] {
  const rest = (log ?? []).filter((e) => e.date !== date);
  const note = why.note?.trim().slice(0, SKIP_NOTE_MAX) || undefined;
  if (!why.reason && !note) return rest;
  return [...rest, { date, ...(why.reason && { reason: why.reason }), ...(note && { note }) }].sort(
    (a, b) => (a.date < b.date ? -1 : 1),
  );
}
