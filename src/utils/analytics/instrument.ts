import {
  EVENING_STATE_VARIABLES,
  MIDDAY_STATE_VARIABLES,
  MORNING_STATE_VARIABLES,
} from '@/constants/dailyState';
import { INSTRUMENT_CHANGES, type InstrumentChange } from '@/constants/instrumentChanges';
import type { ISODateString, StateMeasure, StateSlot } from '@/types';

import { formatDate } from '../date';

/**
 * The instrument-change ledger, read back where a window crosses an entry.
 *
 * Nothing here adjusts a number. A reading answered to an older wording is
 * still a reading, and there is no honest conversion between two questions —
 * so a window that crosses a change keeps every reading and says, next to the
 * figure, that it joins two instruments. The notebook can split the series at
 * the date; the screen can only say where the date is.
 */

/**
 * The changes a window crosses: readings on both sides are possible.
 *
 * A change on the window's first day is not crossed — everything inside is the
 * new version — so the test is strictly after `from`.
 */
export function changesWithin(
  from: ISODateString,
  to: ISODateString,
  changes: InstrumentChange[] = INSTRUMENT_CHANGES,
): InstrumentChange[] {
  return changes.filter((c) => c.date > from && c.date <= to);
}

/** One line for the whole page, when the window crosses anything. */
export function windowChangesNote(
  from: ISODateString,
  to: ISODateString,
  changes: InstrumentChange[] = INSTRUMENT_CHANGES,
): string | null {
  const crossed = changesWithin(from, to, changes);
  if (crossed.length === 0) return null;
  return `The questions changed inside this window. ${describeChanges(crossed)} Figures that cross a change say so.`;
}

/**
 * For a row of one slot's question: what changed about it inside the window.
 */
export function questionChangeNote(
  slot: StateSlot,
  measure: StateMeasure,
  from: ISODateString,
  to: ISODateString,
  changes: InstrumentChange[] = INSTRUMENT_CHANGES,
): string | null {
  const own = changesWithin(from, to, changes).filter(
    (c) => c.source === 'state' && c.slot === slot && c.measure === measure,
  );
  if (own.length === 0) return null;
  return own
    .map((c) => {
      const on = formatDate(c.date);
      if (c.kind === 'wording') {
        return `Reworded on ${on}; before, it asked “${c.before}”. Readings either side answer slightly different questions.`;
      }
      if (c.kind === 'scale') return `Its scale moved from ${c.before} to ${c.after} on ${on}.`;
      return `First asked on ${on}, so only part of this window has it.`;
    })
    .join(' ');
}

/**
 * For a figure that pools one measure across every slot and the quick
 * check-in — the window comparison. Any change to any question feeding it is a
 * change to what the figure averages, including a new slot joining the pool.
 */
export function pooledChangeNote(
  measure: StateMeasure,
  from: ISODateString,
  to: ISODateString,
  changes: InstrumentChange[] = INSTRUMENT_CHANGES,
): string | null {
  const own = changesWithin(from, to, changes).filter((c) => c.measure === measure);
  if (own.length === 0) return null;
  return `The questions behind ${labelOf(measure)} changed inside the days compared. ${describeChanges(own)} Part of this difference may be the questions rather than you.`;
}

/**
 * "27 Aug: quick mood moved from 1–5 to 1–10; the quick check-in began asking
 * energy and stress. 1 Sep: the midday check-in began; morning energy, stress
 * and anxiety reworded."
 */
export function describeChanges(changes: InstrumentChange[]): string {
  const byDate = new Map<ISODateString, InstrumentChange[]>();
  for (const c of [...changes].sort((a, b) => a.date.localeCompare(b.date))) {
    byDate.set(c.date, [...(byDate.get(c.date) ?? []), c]);
  }
  return [...byDate.entries()]
    .map(([date, group]) => `${formatDate(date)}: ${phrases(group).join('; ')}.`)
    .join(' ');
}

/** One phrase per kind of change to one slot (or the quick check-in). */
function phrases(changes: InstrumentChange[]): string[] {
  const groups = new Map<string, InstrumentChange[]>();
  for (const c of changes) {
    const key = `${c.kind}/${c.source}/${c.slot ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  // Scale and additions read first: they change what is counted, wording only
  // what is asked.
  const order = { scale: 0, added: 1, wording: 2 };
  return [...groups.values()]
    .sort((a, b) => order[a[0]!.kind] - order[b[0]!.kind])
    .map((group) => {
      const { kind, source, slot, before, after } = group[0]!;
      const measures = listWord(group.map((c) => labelOf(c.measure)));
      const where = source === 'quick' ? 'quick' : slot!;
      if (kind === 'scale') return `${where} ${measures} moved from ${before} to ${after}`;
      if (kind === 'wording') return `${where} ${measures} reworded`;
      if (source === 'quick') return `the quick check-in began asking ${measures}`;
      return asksAll(slot!, group)
        ? `the ${slot} check-in began`
        : `the ${slot} check-in began asking ${measures}`;
    });
}

const SLOT_VARIABLES = {
  morning: MORNING_STATE_VARIABLES,
  midday: MIDDAY_STATE_VARIABLES,
  evening: EVENING_STATE_VARIABLES,
};

/** True when a group of additions is everything the slot asks — a new slot. */
function asksAll(slot: StateSlot, group: InstrumentChange[]): boolean {
  const asked = new Set(group.map((c) => c.measure));
  return SLOT_VARIABLES[slot].every((v) => asked.has(v.id));
}

function labelOf(measure: StateMeasure): string {
  const variable = [...MORNING_STATE_VARIABLES, ...EVENING_STATE_VARIABLES].find(
    (v) => v.id === measure,
  );
  return (variable?.label ?? measure).toLowerCase();
}

/** "energy", "energy and stress", "energy, stress and anxiety". */
function listWord(words: string[]): string {
  const unique = [...new Set(words)];
  return unique.length <= 1
    ? (unique[0] ?? '')
    : `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`;
}
