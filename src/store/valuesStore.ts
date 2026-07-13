import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import { valuesService } from '@/services/valuesService';
import type { CoreValue } from '@/types';
import { createId, mergeByUpdatedAt, splitPending } from '@/utils';

import { useAuthStore } from './authStore';
import { memoSelector } from './selectorCache';

interface ValuesState {
  values: CoreValue[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(values: CoreValue[]) {
  void cache.set(StorageKeys.values, values);
}

/**
 * The user's core values — the top of the life-design hierarchy. Local-first
 * like every other slice; order is the priority (lower = more important).
 */
export const useValuesStore = create<ValuesState>((set, get) => ({
  values: [],
  loaded: false,

  async load() {
    const cached = await cache.get<CoreValue[]>(StorageKeys.values);
    if (cached) set({ values: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await valuesService.list(uid);
      const { pending } = splitPending(remote, get().values);
      void pending;
      const merged = mergeByUpdatedAt(get().values, remote);
      set({ values: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async add(name) {
    const trimmed = name.trim();
    if (!trimmed) return;
    // De-dupe (case-insensitive).
    if (get().values.some((v) => v.name.toLowerCase() === trimmed.toLowerCase())) return;

    const uid = userId();
    const now = new Date().toISOString();
    const order = get().values.reduce((max, v) => Math.max(max, v.order), -1) + 1;
    const value: CoreValue = {
      id: createId('value'),
      userId: uid ?? 'local',
      name: trimmed,
      order,
      createdAt: now,
      updatedAt: now,
    };
    const next = [...get().values, value];
    set({ values: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await valuesService.create(value);
        set({ values: get().values.map((v) => (v.id === value.id ? saved : v)) });
        persist(get().values);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'values',
          kind: 'create',
          recordId: value.id,
          userId: uid,
          payload: value as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async remove(id) {
    const next = get().values.filter((v) => v.id !== id);
    set({ values: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await valuesService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'values',
          kind: 'delete',
          recordId: id,
          userId: uid,
          payload: {},
        });
      }
    }
  },
}));

export const selectOrderedValues = memoSelector(
  (s: ValuesState) => s.values,
  (s: ValuesState) => [...s.values].sort((a, b) => a.order - b.order),
);
