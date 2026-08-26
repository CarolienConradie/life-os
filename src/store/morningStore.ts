import { create } from 'zustand';

import { morningService } from '@/services/morningService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { MorningEntry } from '@/types';
import { createId, mergeByDate, mergeRemoteRow, todayISO } from '@/utils';

import { useAuthStore } from './authStore';

export interface MorningInput {
  mood?: number;
  energy?: number;
  sleepQuality?: number;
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
  saveToday: (input: MorningInput) => Promise<void>;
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
      // Merge rather than replace: a local entry that hasn't synced yet must
      // not disappear from the UI while its queued write is still in flight.
      const merged = mergeByDate(get().entries, remote);
      set({ entries: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async saveToday(input) {
    const uid = userId();
    const today = todayISO();
    const existing = get().entries.find((e) => e.date === today);
    const entry: MorningEntry = {
      id: existing?.id ?? createId('morn'),
      userId: uid ?? 'local',
      date: today,
      mood: input.mood,
      energy: input.energy,
      sleepQuality: input.sleepQuality,
      excitement: input.excitement,
      morningNote: input.morningNote?.trim() || undefined,
      gratitudeList: input.gratitudeList.map((g) => g.trim()).filter(Boolean),
      affirmationsUsed: input.affirmationsUsed,
      customAffirmations: input.customAffirmations,
      dailyIntention: input.dailyIntention.trim(),
      todayFocus: input.todayFocus?.trim() || undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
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
export const selectTodayMorning = (s: MorningState) =>
  s.entries.find((e) => e.date === todayISO()) ?? null;
