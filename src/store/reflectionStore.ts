import { create } from 'zustand';

import { reflectionService } from '@/services/reflectionService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { IntentionLived, ISODateString, Reflection } from '@/types';
import { createId, localTimezone, mergeByNaturalKey, mergeRemoteRow, todayISO } from '@/utils';

import { useAuthStore } from './authStore';

export interface ReflectionInput {
  mood?: number;
  energy?: number;
  intentionLived?: IntentionLived | null;
  wentWell?: string;
  challenged?: string;
  learned?: string;
  gratitude?: string[];
  tomorrowNotes?: string;
  note?: string;
}

interface ReflectionState {
  reflections: Reflection[];
  loaded: boolean;
  load: () => Promise<void>;
  /** Save the reflection for `date` (default today) — see morningStore. */
  saveToday: (input: ReflectionInput, date?: ISODateString) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(reflections: Reflection[]) {
  void cache.set(StorageKeys.reflections, reflections);
}

export const useReflectionStore = create<ReflectionState>((set, get) => ({
  reflections: [],
  loaded: false,

  async load() {
    const cached = await cache.get<Reflection[]>(StorageKeys.reflections);
    if (cached) set({ reflections: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await reflectionService.list(uid);
      // Natural-key LWW — see morningStore.load().
      const merged = mergeByNaturalKey(get().reflections, remote, (r) => r.date).sort((a, b) =>
        a.date < b.date ? 1 : -1,
      );
      set({ reflections: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async saveToday(input, date) {
    const uid = userId();
    const today = date ?? todayISO();
    const now = new Date().toISOString();
    const existing = get().reflections.find((r) => r.date === today);
    const reflection: Reflection = {
      id: existing?.id ?? createId('refl'),
      userId: uid ?? 'local',
      date: today,
      mood: input.mood ?? existing?.mood,
      energy: input.energy ?? existing?.energy,
      intentionLived: input.intentionLived ?? existing?.intentionLived ?? null,
      wentWell: input.wentWell?.trim() ?? '',
      challenged: input.challenged?.trim() ?? '',
      learned: input.learned?.trim() ?? '',
      gratitude: input.gratitude?.map((g) => g.trim()).filter(Boolean) ?? existing?.gratitude,
      tomorrowNotes: input.tomorrowNotes?.trim() || existing?.tomorrowNotes || undefined,
      note: input.note?.trim() || undefined,
      // Provenance: when this was written and where. `date` says which day it
      // is about; these say when the answer actually happened.
      recordedAt: now,
      timezone: localTimezone(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const next = [reflection, ...get().reflections.filter((r) => r.date !== today)];
    set({ reflections: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await reflectionService.upsert(reflection);
        // Overlay, don't replace — see morningStore.saveToday(). `reflections`
        // has no columns for the evening state check-in (mood / energy) or for
        // gratitude / tomorrowNotes, so the mapped server row comes back
        // without them.
        const reconciled = mergeRemoteRow(reflection, saved);
        set({ reflections: [reconciled, ...get().reflections.filter((r) => r.date !== today)] });
        persist(get().reflections);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'reflection',
          kind: 'upsert',
          recordId: reflection.id,
          userId: uid,
          payload: reflection as unknown as Record<string, unknown>,
        });
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────
export const selectReflectionFor = (date: ISODateString) => (s: ReflectionState) =>
  s.reflections.find((r) => r.date === date) ?? null;

export const selectTodayReflection = (s: ReflectionState) =>
  s.reflections.find((r) => r.date === todayISO()) ?? null;
