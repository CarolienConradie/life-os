import { create } from 'zustand';

import { cycleService } from '@/services/cycleService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { FlowIntensity, PainArea, PeriodEntry } from '@/types';
import { createId, mergeByUpdatedAt, splitPending } from '@/utils';

import { useAuthStore } from './authStore';
import { memoSelector } from './selectorCache';

export interface NewPeriodInput {
  startDate: string;
  endDate?: string;
  flow?: FlowIntensity;
  symptoms?: string[];
  crampIntensity?: number;
  painAreas?: PainArea[];
  sleepQuality?: number;
  energy?: number;
  mood?: number;
  medications?: string[];
  notes?: string;
}

interface CycleState {
  periods: PeriodEntry[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: NewPeriodInput) => Promise<void>;
  update: (id: string, patch: Partial<PeriodEntry>) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(periods: PeriodEntry[]) {
  void cache.set(StorageKeys.cycle, periods);
}

export const useCycleStore = create<CycleState>((set, get) => ({
  periods: [],
  loaded: false,

  async load() {
    const cached = await cache.get<PeriodEntry[]>(StorageKeys.cycle);
    if (cached) set({ periods: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await cycleService.list(uid);
      const { pending } = splitPending(remote, get().periods);
      void pending;
      const merged = mergeByUpdatedAt(get().periods, remote);
      set({ periods: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async add(input) {
    const uid = userId();
    const now = new Date().toISOString();
    const entry: PeriodEntry = {
      id: createId('period'),
      userId: uid ?? 'local',
      startDate: input.startDate,
      endDate: input.endDate,
      flow: input.flow,
      symptoms: input.symptoms ?? [],
      crampIntensity: input.crampIntensity,
      painAreas: input.painAreas,
      sleepQuality: input.sleepQuality,
      energy: input.energy,
      mood: input.mood,
      medications: input.medications,
      notes: input.notes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    const next = [entry, ...get().periods];
    set({ periods: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await cycleService.create(entry);
        set({ periods: get().periods.map((e) => (e.id === entry.id ? saved : e)) });
        persist(get().periods);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'cycle',
          kind: 'create',
          recordId: entry.id,
          userId: uid,
          payload: entry as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async update(id, patch) {
    const next = get().periods.map((e) =>
      e.id === id ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e,
    );
    set({ periods: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await cycleService.update(id, patch);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'cycle',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: patch as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async remove(id) {
    const next = get().periods.filter((e) => e.id !== id);
    set({ periods: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await cycleService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'cycle',
          kind: 'delete',
          recordId: id,
          userId: uid,
          payload: {},
        });
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────
/** Periods newest-first by start date (stable reference — safe for Zustand v5). */
export const selectSortedPeriods = memoSelector(
  (s: CycleState) => s.periods,
  (s: CycleState) =>
    [...s.periods].sort((a, b) =>
      a.startDate < b.startDate ? 1 : a.startDate > b.startDate ? -1 : 0,
    ),
);
