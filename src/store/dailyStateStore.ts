import { create } from 'zustand';

import { ALL_STATE_MEASURES } from '@/constants/dailyState';
import { dailyStateService } from '@/services/dailyStateService';
import { StorageKeys } from '@/services/storage';
import type {
  DailyStateCheckIn,
  ISODateString,
  StateMeasure,
  StateSlot,
  StateSource,
} from '@/types';
import { createId, localTimezone, todayISO } from '@/utils';

import { currentUserId } from './currentUser';
import { type EntrySlice, loadEntries, restoreEntry, saveEntry } from './dayEntrySync';

/** What a ritual submits. An absent measure is normalised to an explicit
 *  `null` — "shown and not answered" — never to a default number. */
export type DailyStateInput = Partial<Record<StateMeasure, number | null>> & {
  note?: string;
  /** How long the screen was open and foregrounded; null when interrupted. */
  durationMs?: number | null;
};

interface DailyStateState {
  entries: DailyStateCheckIn[];
  loaded: boolean;
  load: () => Promise<void>;
  /** Record (or re-record) a slot. Defaults to today. */
  save: (slot: StateSlot, input: DailyStateInput, date?: ISODateString) => Promise<void>;
  /** Put back an entry from the conflict log. See `restoreEntry`. */
  restore: (lost: Partial<DailyStateCheckIn>) => Promise<void>;
}

/** The natural key: one check-in per slot per local day. */
export function stateKey(entry: Pick<DailyStateCheckIn, 'eventDate' | 'slot'>): string {
  return `${entry.eventDate}#${entry.slot}`;
}

/** Later in the day = larger. Ranked explicitly rather than compared as
 *  strings, which would sort midday before morning. */
const SLOT_ORDER: Record<StateSlot, number> = { morning: 0, midday: 1, evening: 2 };

export const dailyStateEntries: EntrySlice<DailyStateCheckIn> = {
  entity: 'dailyState',
  service: () => dailyStateService,
  cacheKey: StorageKeys.dailyState,
  read: () => useDailyStateStore.getState().entries,
  write: (entries) => useDailyStateStore.setState({ entries }),
  markLoaded: () => useDailyStateStore.setState({ loaded: true }),
  keyOf: stateKey,
  // Newest first throughout, as every other slice is: within a day the later
  // slot comes first.
  order: (a, b) =>
    a.eventDate !== b.eventDate
      ? a.eventDate < b.eventDate
        ? 1
        : -1
      : SLOT_ORDER[b.slot] - SLOT_ORDER[a.slot],
};

/**
 * Daily state check-ins — the research instrument.
 *
 * Local-first like every other slice: the ritual must work offline and never
 * block on the network. The one rule that is specific to this store is that
 * **nothing is ever defaulted**. A measure the user didn't answer is stored as
 * `null` and stays `null`; there is no mid-scale fallback anywhere in this file.
 */
export const useDailyStateStore = create<DailyStateState>((_set, get) => ({
  entries: [],
  loaded: false,

  load: () => loadEntries(dailyStateEntries),

  async save(slot, input, date) {
    const uid = currentUserId();
    const eventDate = date ?? todayISO();
    const key = `${eventDate}#${slot}`;
    const existing = get().entries.find((e) => stateKey(e) === key);
    const now = new Date().toISOString();

    // Every measure is written explicitly. An input that omits a key clears it
    // to null rather than silently inheriting the previous answer: re-opening a
    // ritual and skipping a question means "no answer", not "same as before".
    const measures = Object.fromEntries(
      ALL_STATE_MEASURES.map((m) => [m, input[m] ?? null]),
    ) as Record<StateMeasure, number | null>;

    const entry: DailyStateCheckIn = {
      id: existing?.id ?? createId('state'),
      userId: uid ?? 'local',
      eventDate,
      slot,
      // The instant this answer was given. Distinct from `eventDate`, which is
      // the day the answer is *about* — they diverge on retrospective entry.
      recordedAt: now,
      timezone: localTimezone(),
      source: 'manual' as StateSource,
      // An edit keeps the duration of the answer it edits. Re-opening a check-in
      // to move one slider takes two seconds, and recording that would make
      // every correction look like a careless answer.
      durationMs: existing ? (existing.durationMs ?? null) : (input.durationMs ?? null),
      ...measures,
      note: input.note?.trim() || undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await saveEntry(dailyStateEntries, entry);
  },

  restore: (lost) => restoreEntry(dailyStateEntries, lost),
}));

// Selectors

export const selectStateFor =
  (date: ISODateString, slot: StateSlot) =>
  (s: DailyStateState): DailyStateCheckIn | null =>
    s.entries.find((e) => e.eventDate === date && e.slot === slot) ?? null;
