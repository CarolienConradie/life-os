import { create } from 'zustand';

import { dayContextService } from '@/services/dayContextService';
import { cache, StorageKeys } from '@/services/storage';
import type { DayContext, DayContextKind, ISODateString } from '@/types';
import { createId, todayISO } from '@/utils';

import { currentUserId } from './currentUser';
import {
  addRecord,
  type EditableSlice,
  editRecords,
  forgetRecord,
  loadRecords,
  removeRecords,
} from './recordSync';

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

export const dayContextRecords: EditableSlice<DayContext> = {
  entity: 'dayContext',
  service: () => dayContextService,
  cacheKey: StorageKeys.dayContext,
  read: () => useDayContextStore.getState().items,
  write: (items) => useDayContextStore.setState({ items }),
  markLoaded: () => useDayContextStore.setState({ loaded: true }),
  newest: 'first',
  shape: (items) => [...items].sort((a, b) => (a.date < b.date ? 1 : -1)),
};

/**
 * One-time rescue of the old `eventsStore` cache.
 *
 * `DayEvent` was `{date, title}` with no kind, no table and no sync, written
 * only by the now-retired Daily Overview screen. Whatever is in this device's
 * cache is the only copy that exists, so it is imported as `kind: 'other'` with
 * the title as the note rather than being stranded. Runs only when the new
 * cache is empty, so it cannot re-import after the user deletes something.
 */
async function importLegacyEvents(): Promise<void> {
  if (await cache.get(StorageKeys.dayContext)) return;
  const legacy = await cache.get<{ id: string; date: string; title: string; createdAt: string }[]>(
    StorageKeys.events,
  );
  if (!legacy || legacy.length === 0) return;
  const imported: DayContext[] = legacy.map((e) => ({
    id: e.id,
    userId: currentUserId() ?? 'local',
    date: e.date,
    kind: 'other',
    note: e.title,
    createdAt: e.createdAt,
    updatedAt: e.createdAt,
  }));
  await cache.set(StorageKeys.dayContext, imported);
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
export const useDayContextStore = create<DayContextState>(() => ({
  items: [],
  loaded: false,

  async load() {
    await importLegacyEvents();
    await loadRecords(dayContextRecords);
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
    await addRecord(dayContextRecords, item);
  },

  update: (id, patch) => editRecords(dayContextRecords, new Map([[id, patch]])),

  forget: (id) => forgetRecord(dayContextRecords, id),

  remove: (id) => removeRecords(dayContextRecords, [id]),
}));

// Selectors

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
