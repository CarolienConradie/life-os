import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import { reflectionService } from '@/services/reflectionService';
import { isSupabaseConfigured } from '@/services/supabase';
import { useAuthStore } from './authStore';
import type { IntentionLived, Reflection } from '@/types';
import { createId, todayISO } from '@/utils';

export interface ReflectionInput {
  intentionLived?: IntentionLived | null;
  wentWell?: string;
  challenged?: string;
  learned?: string;
  note?: string;
}

interface ReflectionState {
  reflections: Reflection[];
  loaded: boolean;
  load: () => Promise<void>;
  saveToday: (input: ReflectionInput) => Promise<void>;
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
      set({ reflections: remote, loaded: true });
      persist(remote);
    } catch {
      set({ loaded: true });
    }
  },

  async saveToday(input) {
    const uid = userId();
    const today = todayISO();
    const existing = get().reflections.find((r) => r.date === today);
    const reflection: Reflection = {
      id: existing?.id ?? createId('refl'),
      userId: uid ?? 'local',
      date: today,
      intentionLived: input.intentionLived ?? existing?.intentionLived ?? null,
      wentWell: input.wentWell?.trim() ?? '',
      challenged: input.challenged?.trim() ?? '',
      learned: input.learned?.trim() ?? '',
      note: input.note?.trim() || undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    const next = [reflection, ...get().reflections.filter((r) => r.date !== today)];
    set({ reflections: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await reflectionService.upsert(reflection);
        set({ reflections: [saved, ...get().reflections.filter((r) => r.date !== today)] });
        persist(get().reflections);
      } catch {
        /* keep local */
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────
export const selectTodayReflection = (s: ReflectionState) =>
  s.reflections.find((r) => r.date === todayISO()) ?? null;
