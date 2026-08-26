import { create } from 'zustand';

import { morningService } from '@/services/morningService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { ISODateString, MorningEntry } from '@/types';
import { createId, localTimezone, mergeByNaturalKey, mergeRemoteRow, todayISO } from '@/utils';

import { useAuthStore } from './authStore';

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
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(entries: MorningEntry[]) {
  void cache.set(StorageKeys.morning, entries);
}

/**
 * Morning Mindset entries — one per day (gratitude, affirmations, intention).
 * Local-first like the other journaling slices: the ritual must work offline
 * and never block on the network.
 */
export const useMorningStore = create<MorningState>((set, get) => ({
  entries: [],
  loaded: false,

  async load() {
    const cached = await cache.get<MorningEntry[]>(StorageKeys.morning);
    if (cached) set({ entries: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await morningService.list(uid);
      // Natural-key LWW: these rows carry `updated_at` since migration 0038, so
      // a fresher local edit now wins over a stale server copy instead of the
      // server always winning. Keyed on `date` because the client id and the
      // server id differ for a row that hasn't synced yet.
      const merged = mergeByNaturalKey(get().entries, remote, (e) => e.date).sort((a, b) =>
        a.date < b.date ? 1 : -1,
      );
      set({ entries: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async saveToday(input, date) {
    const uid = userId();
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
    const next = [entry, ...get().entries.filter((e) => e.date !== today)];
    set({ entries: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await morningService.upsert(entry);
        // Overlay, don't replace. `morning_entries` has no columns for the
        // morning state check-in (mood / energy / sleepQuality / excitement /
        // morningNote / todayFocus), so the mapped server row comes back
        // without them — assigning it straight into state erased them from
        // memory, and the persist() below wrote that loss to disk.
        const reconciled = mergeRemoteRow(entry, saved);
        set({ entries: [reconciled, ...get().entries.filter((e) => e.date !== today)] });
        persist(get().entries);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'morning',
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
export const selectMorningFor = (date: ISODateString) => (s: MorningState) =>
  s.entries.find((e) => e.date === date) ?? null;

export const selectTodayMorning = (s: MorningState) =>
  s.entries.find((e) => e.date === todayISO()) ?? null;
