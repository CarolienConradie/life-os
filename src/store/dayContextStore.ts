import { create } from 'zustand';

import { dayContextService } from '@/services/dayContextService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import {
  hydrateSyncLedger,
  noteDeletedLocally,
  noteDeletedRemotely,
  noteSynced,
  reconcileDeletions,
} from '@/services/syncLedger';
import { enqueueMissingCreates, useSyncQueue } from '@/services/syncQueue';
import type { DayContext, DayContextKind, ISODateString } from '@/types';
import { createId, mergeByUpdatedAt, splitPending, todayISO } from '@/utils';

import { currentUserId } from './currentUser';

interface DayContextState {
  items: DayContext[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (date: ISODateString, kind: DayContextKind, note?: string) => Promise<void>;
  update: (id: string, patch: Partial<DayContext>) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Drop a context tag the server has already deleted (a realtime DELETE). Local only. */
  forget: (id: string) => void;
}

function persist(items: DayContext[]) {
  void cache.set(StorageKeys.dayContext, items);
}

/**
 * One-time rescue of the old `eventsStore` cache.
 *
 * `DayEvent` was `{date, title}` with no kind, no table and no sync, written
 * only by the now-retired Daily Overview screen. Whatever is in this device's
 * cache is the only copy that exists, so it is imported as `kind: 'other'` with
 * the title as the note rather than being stranded. Runs only when the new
 * cache is empty, so it cannot re-import after the user deletes something.
 */
async function importLegacyEvents(): Promise<DayContext[]> {
  const legacy = await cache.get<{ id: string; date: string; title: string; createdAt: string }[]>(
    StorageKeys.events,
  );
  if (!legacy || legacy.length === 0) return [];
  const imported: DayContext[] = legacy.map((e) => ({
    id: e.id,
    userId: currentUserId() ?? 'local',
    date: e.date,
    kind: 'other',
    note: e.title,
    createdAt: e.createdAt,
    updatedAt: e.createdAt,
  }));
  persist(imported);
  return imported;
}

/**
 * Contextual markers for a day — the layer that explains an outlier.
 *
 * Without this, an unusually bad week reads as unexplained variance; with it,
 * "ill" and "deadline" are variables the analysis can condition on. It replaces
 * the old `eventsStore`, whose `DayEvent` was a free-text title with no kind, no
 * table and no sync.
 *
 * Several markers per day are legitimate (ill *and* travelling), so this is a
 * plain id-keyed entity rather than one-row-per-day.
 */
export const useDayContextStore = create<DayContextState>((set, get) => ({
  items: [],
  loaded: false,

  async load() {
    const cached = await cache.get<DayContext[]>(StorageKeys.dayContext);
    const seeded = cached ?? (await importLegacyEvents());
    if (seeded.length > 0 || cached) set({ items: seeded, loaded: true });

    const uid = currentUserId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    await hydrateSyncLedger();
    try {
      // Settle deletions in both directions before merging — see tasksStore.
      const { remote, local } = reconcileDeletions(
        'dayContext',
        await dayContextService.list(uid),
        get().items,
      );
      const { pending } = splitPending(remote, local);
      const merged = mergeByUpdatedAt(local, remote).sort((a, b) => (a.date < b.date ? 1 : -1));
      set({ items: merged, loaded: true });
      persist(merged);
      noteSynced(
        'dayContext',
        remote.map((i) => i.id),
      );
      enqueueMissingCreates('dayContext', pending, uid);
    } catch {
      set({ loaded: true });
    }
  },

  async add(date, kind, note) {
    const uid = currentUserId();
    const now = new Date().toISOString();
    const item: DayContext = {
      id: createId('ctx'),
      userId: uid ?? 'local',
      date: date || todayISO(),
      kind,
      note: note?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    const next = [item, ...get().items];
    set({ items: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await dayContextService.create(item);
        set({ items: get().items.map((i) => (i.id === item.id ? saved : i)) });
        persist(get().items);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'dayContext',
          kind: 'create',
          recordId: item.id,
          userId: uid,
          payload: item as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async update(id, patch) {
    const now = new Date().toISOString();
    const next = get().items.map((i) => (i.id === id ? { ...i, ...patch, updatedAt: now } : i));
    set({ items: next });
    persist(next);

    const uid = currentUserId();
    if (uid && isSupabaseConfigured) {
      try {
        await dayContextService.update(id, patch);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'dayContext',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: patch as unknown as Record<string, unknown>,
        });
      }
    }
  },

  forget(id) {
    noteDeletedRemotely('dayContext', id);
    if (!get().items.some((i) => i.id === id)) return;
    const next = get().items.filter((i) => i.id !== id);
    set({ items: next });
    persist(next);
  },

  async remove(id) {
    const next = get().items.filter((i) => i.id !== id);
    set({ items: next });
    persist(next);
    // Tombstone first: until the server stops returning this row, a load would
    // otherwise merge it straight back in.
    noteDeletedLocally('dayContext', id);

    const uid = currentUserId();
    if (uid && isSupabaseConfigured) {
      try {
        await dayContextService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'dayContext',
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

/**
 * Per-`date` cache so the selector returns a **stable reference** until
 * `items` changes.
 *
 * A bare `s.items.filter(...)` builds a new array every render, and Zustand v5
 * compares selector output by reference — so the component re-renders, which
 * re-runs the selector, which builds another new array. That is an infinite
 * loop, and it is the same shape as `selectRecentCheckIns` in `wellnessStore`.
 */
const _contextCache = new Map<string, { src: DayContext[]; out: DayContext[] }>();
export const selectContextFor = (date: ISODateString) => (s: DayContextState) => {
  const hit = _contextCache.get(date);
  if (hit && hit.src === s.items) return hit.out;
  const out = s.items.filter((i) => i.date === date);
  _contextCache.set(date, { src: s.items, out });
  return out;
};
