import { create } from 'zustand';

import { morningService } from '@/services/morningService';
import { StorageKeys } from '@/services/storage';
import type { ISODateString, MorningEntry } from '@/types';
import { createId, localTimezone, todayISO } from '@/utils';

import { currentUserId } from './currentUser';
import { type EntrySlice, loadEntries, restoreEntry, saveEntry } from './dayEntrySync';

export interface MorningInput {
  /**
   * @deprecated Morning STATE moved to `daily_state_checkins` in Phase 1 — the
   * ritual no longer collects these. They remain on the type and are carried
   * forward on save so historical entries keep the values they already hold.
   */
  mood?: number;
  /** @deprecated see `mood`. */
  energy?: number;
  /** @deprecated see `mood`. */
  sleepQuality?: number;
  /** @deprecated see `mood`. */
  excitement?: number;
  morningNote?: string;
  gratitudeList: string[];
  affirmationsUsed: string[];
  customAffirmations: string[];
  dailyIntention: string;
  todayFocus?: string;
}

interface MorningState {
  entries: MorningEntry[];
  loaded: boolean;
  load: () => Promise<void>;
  /** Save the entry for `date` (default today). A date is accepted so a missed
   *  morning can be caught up within the catch-up window — see
   *  `CATCH_UP_DAYS`. */
  saveToday: (input: MorningInput, date?: ISODateString) => Promise<void>;
  /** Put back an entry from the conflict log. See `restoreEntry`. */
  restore: (lost: Partial<MorningEntry>) => Promise<void>;
}

export const morningEntries: EntrySlice<MorningEntry> = {
  entity: 'morning',
  service: () => morningService,
  cacheKey: StorageKeys.morning,
  read: () => useMorningStore.getState().entries,
  write: (entries) => useMorningStore.setState({ entries }),
  markLoaded: () => useMorningStore.setState({ loaded: true }),
  keyOf: (e) => e.date,
  order: (a, b) => (a.date < b.date ? 1 : -1),
};

/**
 * Morning Mindset entries — one per day (gratitude, affirmations, intention).
 * Local-first like the other journaling slices: the ritual must work offline
 * and never block on the network.
 */
export const useMorningStore = create<MorningState>((_set, get) => ({
  entries: [],
  loaded: false,

  load: () => loadEntries(morningEntries),

  async saveToday(input, date) {
    const uid = currentUserId();
    const today = date ?? todayISO();
    const now = new Date().toISOString();
    const existing = get().entries.find((e) => e.date === today);
    const entry: MorningEntry = {
      id: existing?.id ?? createId('morn'),
      userId: uid ?? 'local',
      date: today,
      // Retired fields: carried forward from the stored entry when the caller
      // omits them, so a re-save from the current ritual — which no longer
      // collects them — cannot blank out a historical morning's state.
      mood: input.mood ?? existing?.mood,
      energy: input.energy ?? existing?.energy,
      sleepQuality: input.sleepQuality ?? existing?.sleepQuality,
      excitement: input.excitement ?? existing?.excitement,
      morningNote: input.morningNote?.trim() || undefined,
      gratitudeList: input.gratitudeList.map((g) => g.trim()).filter(Boolean),
      affirmationsUsed: input.affirmationsUsed,
      customAffirmations: input.customAffirmations,
      dailyIntention: input.dailyIntention.trim(),
      todayFocus: input.todayFocus?.trim() || undefined,
      // Provenance: when this was written and where. `date` says which day it
      // is about; these say when the answer actually happened.
      recordedAt: now,
      timezone: localTimezone(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await saveEntry(morningEntries, entry);
  },

  restore: (lost) => restoreEntry(morningEntries, lost),
}));

// Selectors
export const selectMorningFor = (date: ISODateString) => (s: MorningState) =>
  s.entries.find((e) => e.date === date) ?? null;

export const selectTodayMorning = (s: MorningState) =>
  s.entries.find((e) => e.date === todayISO()) ?? null;
