import { create } from 'zustand';

import { ALL_STATE_MEASURES } from '@/constants/dailyState';
import { dailyStateService } from '@/services/dailyStateService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type {
  DailyStateCheckIn,
  ISODateString,
  StateMeasure,
  StateSlot,
  StateSource,
} from '@/types';
import { createId, mergeByNaturalKey, mergeRemoteRow, todayISO } from '@/utils';

import { useAuthStore } from './authStore';

/** What a ritual submits. An absent measure is normalised to an explicit
 *  `null` — "shown and not answered" — never to a default number. */
export type DailyStateInput = Partial<Record<StateMeasure, number | null>> & {
  note?: string;
};

interface DailyStateState {
  entries: DailyStateCheckIn[];
  loaded: boolean;
  load: () => Promise<void>;
  /** Record (or re-record) a slot. Defaults to today. */
  save: (slot: StateSlot, input: DailyStateInput, date?: ISODateString) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(entries: DailyStateCheckIn[]) {
  void cache.set(StorageKeys.dailyState, entries);
}

/** The natural key: one check-in per slot per local day. */
export function stateKey(entry: Pick<DailyStateCheckIn, 'eventDate' | 'slot'>): string {
  return `${entry.eventDate}#${entry.slot}`;
}

/** Best-effort IANA zone. Undefined rather than a guess when unavailable — a
 *  fabricated timezone is worse than a missing one. */
function localTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

function sortEntries(entries: DailyStateCheckIn[]): DailyStateCheckIn[] {
  return [...entries].sort((a, b) => {
    if (a.eventDate !== b.eventDate) return a.eventDate < b.eventDate ? 1 : -1;
    // Reverse-chronological throughout, matching every other slice's "newest
    // first": within a day the evening slot is the more recent one.
    return a.slot === b.slot ? 0 : a.slot === 'evening' ? -1 : 1;
  });
}

/**
 * Daily state check-ins — the research instrument.
 *
 * Local-first like every other slice: the ritual must work offline and never
 * block on the network. The one rule that is specific to this store is that
 * **nothing is ever defaulted**. A measure the user didn't answer is stored as
 * `null` and stays `null`; there is no mid-scale fallback anywhere in this file.
 */
export const useDailyStateStore = create<DailyStateState>((set, get) => ({
  entries: [],
  loaded: false,

  async load() {
    const cached = await cache.get<DailyStateCheckIn[]>(StorageKeys.dailyState);
    if (cached) set({ entries: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await dailyStateService.list(uid);
      // Join on (date, slot), not id: an unsynced local row carries a client id
      // while its server counterpart has a generated one, so an id-keyed merge
      // would show the same slot twice.
      const merged = sortEntries(mergeByNaturalKey(get().entries, remote, stateKey));
      set({ entries: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async save(slot, input, date) {
    const uid = userId();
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
      ...measures,
      note: input.note?.trim() || undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const next = sortEntries([entry, ...get().entries.filter((e) => stateKey(e) !== key)]);
    set({ entries: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await dailyStateService.upsert(entry);
        const reconciled = mergeRemoteRow(entry, saved);
        set({
          entries: sortEntries([reconciled, ...get().entries.filter((e) => stateKey(e) !== key)]),
        });
        persist(get().entries);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'dailyState',
          kind: 'upsert',
          recordId: entry.id,
          userId: uid,
          payload: entry as unknown as Record<string, unknown>,
        });
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────

export const selectStateFor =
  (date: ISODateString, slot: StateSlot) =>
  (s: DailyStateState): DailyStateCheckIn | null =>
    s.entries.find((e) => e.eventDate === date && e.slot === slot) ?? null;

export const selectTodayMorningState = (s: DailyStateState): DailyStateCheckIn | null =>
  selectStateFor(todayISO(), 'morning')(s);

export const selectTodayEveningState = (s: DailyStateState): DailyStateCheckIn | null =>
  selectStateFor(todayISO(), 'evening')(s);

/**
 * How many of a slot's questions were actually answered.
 *
 * Coverage is the first thing baseline analysis needs: a day with two answers
 * and a day with eleven are not comparable, and a mean over a mostly-blank slot
 * is not a measurement. Kept alongside the data rather than derived at analysis
 * time so it can never be forgotten.
 */
export function answeredCount(entry: DailyStateCheckIn, measures: StateMeasure[]): number {
  return measures.filter((m) => entry[m] != null).length;
}
