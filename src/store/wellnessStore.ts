import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import { wellnessService } from '@/services/wellnessService';
import type { WellnessCheckIn } from '@/types';
import { createId, todayISO } from '@/utils';

import { useAuthStore } from './authStore';

export interface WellnessInput {
  mood: number;
  energy: number;
  focus: number;
  stress: number;
  sleepQuality: number;
  note?: string;
}

interface WellnessState {
  checkIns: WellnessCheckIn[];
  loaded: boolean;
  load: () => Promise<void>;
  saveToday: (input: WellnessInput) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(checkIns: WellnessCheckIn[]) {
  void cache.set(StorageKeys.wellness, checkIns);
}

export const useWellnessStore = create<WellnessState>((set, get) => ({
  checkIns: [],
  loaded: false,

  async load() {
    const cached = await cache.get<WellnessCheckIn[]>(StorageKeys.wellness);
    if (cached) set({ checkIns: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await wellnessService.list(uid);
      set({ checkIns: remote, loaded: true });
      persist(remote);
    } catch {
      set({ loaded: true });
    }
  },

  async saveToday(input) {
    const uid = userId();
    const today = todayISO();
    const existing = get().checkIns.find((c) => c.date === today);
    const checkIn: WellnessCheckIn = {
      id: existing?.id ?? createId('well'),
      userId: uid ?? 'local',
      date: today,
      mood: input.mood,
      energy: input.energy,
      focus: input.focus,
      stress: input.stress,
      sleepQuality: input.sleepQuality,
      note: input.note?.trim() || undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    const next = [checkIn, ...get().checkIns.filter((c) => c.date !== today)];
    set({ checkIns: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await wellnessService.upsert(checkIn);
        set({ checkIns: [saved, ...get().checkIns.filter((c) => c.date !== today)] });
        persist(get().checkIns);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'wellness',
          kind: 'upsert',
          recordId: checkIn.id,
          userId: uid,
          payload: checkIn as unknown as Record<string, unknown>,
        });
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────
export const selectTodayCheckIn = (s: WellnessState) =>
  s.checkIns.find((c) => c.date === todayISO()) ?? null;

// Per-`count` cache: returns a stable reference until `s.checkIns` changes, so
// using this as a Zustand v5 selector doesn't trigger an infinite render loop.
const _recentCache = new Map<number, { src: WellnessCheckIn[]; out: WellnessCheckIn[] }>();
export const selectRecentCheckIns = (count: number) => (s: WellnessState) => {
  const hit = _recentCache.get(count);
  if (hit && hit.src === s.checkIns) return hit.out;
  const out = [...s.checkIns].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, count);
  _recentCache.set(count, { src: s.checkIns, out });
  return out;
};
