import { create } from 'zustand';

import { journalService } from '@/services/journalService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { JournalEntry } from '@/types';
import { createId, todayISO } from '@/utils';

import { useAuthStore } from './authStore';
import { memoSelector } from './selectorCache';

export interface JournalInput {
  title?: string;
  body: string;
  date?: string;
}

interface JournalState {
  entries: JournalEntry[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: JournalInput) => Promise<void>;
  update: (id: string, patch: { title?: string; body?: string }) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(entries: JournalEntry[]) {
  void cache.set(StorageKeys.journal, entries);
}

function mergeById(local: JournalEntry[], remote: JournalEntry[]): JournalEntry[] {
  const byId = new Map(local.map((e) => [e.id, e]));
  for (const r of remote) {
    const existing = byId.get(r.id);
    // Last-write-wins on updatedAt so a fresh local edit isn't clobbered.
    if (!existing || existing.updatedAt <= r.updatedAt) byId.set(r.id, r);
  }
  return [...byId.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/**
 * Free-form journal entries — local-first, background-synced. Distinct from mood
 * check-ins (structured) and the evening reflection (guided prompts).
 */
export const useJournalStore = create<JournalState>((set, get) => ({
  entries: [],
  loaded: false,

  async load() {
    const cached = await cache.get<JournalEntry[]>(StorageKeys.journal);
    if (cached) set({ entries: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await journalService.list(uid);
      const merged = mergeById(get().entries, remote);
      set({ entries: merged, loaded: true });
      persist(merged);
    } catch {
      set({ loaded: true });
    }
  },

  async add(input) {
    const uid = userId();
    const now = new Date().toISOString();
    const entry: JournalEntry = {
      id: createId('journal'),
      userId: uid ?? 'local',
      date: input.date ?? todayISO(),
      title: input.title?.trim() || undefined,
      body: input.body.trim(),
      createdAt: now,
      updatedAt: now,
    };
    const next = [entry, ...get().entries];
    set({ entries: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await journalService.create(entry);
        set({ entries: get().entries.map((e) => (e.id === entry.id ? saved : e)) });
        persist(get().entries);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'journal',
          kind: 'create',
          recordId: entry.id,
          userId: uid,
          payload: entry as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async update(id, patch) {
    const next = get().entries.map((e) =>
      e.id === id
        ? {
            ...e,
            ...('title' in patch ? { title: patch.title?.trim() || undefined } : {}),
            ...('body' in patch ? { body: (patch.body ?? '').trim() } : {}),
            updatedAt: new Date().toISOString(),
          }
        : e,
    );
    set({ entries: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await journalService.update(id, patch);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'journal',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: patch as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async remove(id) {
    const next = get().entries.filter((e) => e.id !== id);
    set({ entries: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await journalService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'journal',
          kind: 'delete',
          recordId: id,
          userId: uid,
          payload: {},
        });
      }
    }
  },
}));

export const selectJournalEntries = memoSelector(
  (s: JournalState) => s.entries,
  (s: JournalState) => s.entries,
);
