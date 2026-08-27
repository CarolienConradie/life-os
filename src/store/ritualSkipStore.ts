import { create } from 'zustand';

import { ritualSkipService } from '@/services/ritualSkipService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { RitualSkip } from '@/types';
import { createId, fireCompletionFeedback, todayISO } from '@/utils';

import { useAuthStore } from './authStore';

/**
 * Per-day record of rituals the user chose to skip — the morning start and
 * evening reflection. Life happens; a skipped ritual drops off Today's agenda
 * for that date rather than nagging.
 *
 * **This is the missingness log, and it now syncs** (migration 0040). It was
 * device-local on the reasoning that a skip is a transient "not today" signal.
 * That is true for the UI and false for the research: a day with no entry is
 * ambiguous between "declined" and "never opened the app", and missingness here
 * is not random — the days a reflection gets skipped are disproportionately the
 * hard ones. Losing that distinction on a device change loses the only thing
 * that separates a decision from an absence.
 *
 * The in-memory shape stays a `date → rituals` map because that is what the UI
 * reads; the wire shape is one row per (date, ritual).
 */
type Ritual = 'morning' | 'midday' | 'evening';

interface RitualSkipState {
  /** date → set of skipped rituals, e.g. { '2026-07-26': ['morning'] }. */
  skips: Record<string, Ritual[]>;
  loaded: boolean;
  load: () => Promise<void>;
  skip: (ritual: Ritual, date?: string) => void;
  unskip: (ritual: Ritual, date?: string) => void;
  isSkipped: (ritual: Ritual, date?: string) => boolean;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

/**
 * Send a skip change, falling back to the outbox.
 *
 * The natural key is (user, date, ritual), so the queue's `recordId` is that
 * key rather than a row id — the client may never have seen the server's id,
 * and a delete has to be expressible without one.
 */
async function push(kind: 'upsert' | 'delete', ritual: Ritual, date: string): Promise<void> {
  const uid = userId();
  if (!uid || !isSupabaseConfigured) return;

  const record: RitualSkip = {
    id: createId('skip'),
    userId: uid,
    date,
    ritual,
    createdAt: new Date().toISOString(),
  };
  try {
    if (kind === 'upsert') await ritualSkipService.upsert(record);
    else await ritualSkipService.remove(uid, date, ritual);
  } catch {
    useSyncQueue.getState().enqueue({
      entity: 'ritualSkip',
      kind,
      recordId: `${date}#${ritual}`,
      userId: uid,
      payload: record as unknown as Record<string, unknown>,
    });
  }
}

export const useRitualSkipStore = create<RitualSkipState>((set, get) => ({
  skips: {},
  loaded: false,

  async load() {
    const cached = await cache.get<Record<string, Ritual[]>>(StorageKeys.ritualSkips);
    if (cached) set({ skips: cached, loaded: true });

    const uid = userId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await ritualSkipService.list(uid);
      // Union, not replace. A skip is monotonic in practice — recorded, then
      // occasionally undone — and an unsynced local skip must not vanish while
      // its queued write is still in flight. An unskip removes the row on both
      // sides, so a genuinely-undone skip does not come back.
      const merged: Record<string, Ritual[]> = { ...get().skips };
      for (const row of remote) {
        const current = merged[row.date] ?? [];
        if (!current.includes(row.ritual)) merged[row.date] = [...current, row.ritual];
      }
      set({ skips: merged, loaded: true });
      void cache.set(StorageKeys.ritualSkips, merged);
    } catch {
      set({ loaded: true });
    }
  },

  skip(ritual, date = todayISO()) {
    const current = get().skips[date] ?? [];
    if (current.includes(ritual)) return;
    const next = { ...get().skips, [date]: [...current, ritual] };
    set({ skips: next });
    void cache.set(StorageKeys.ritualSkips, next);
    void fireCompletionFeedback('skipped');
    void push('upsert', ritual, date);
  },

  unskip(ritual, date = todayISO()) {
    const current = get().skips[date] ?? [];
    if (!current.includes(ritual)) return;
    const next = { ...get().skips, [date]: current.filter((r) => r !== ritual) };
    set({ skips: next });
    void cache.set(StorageKeys.ritualSkips, next);
    void push('delete', ritual, date);
  },

  isSkipped(ritual, date = todayISO()) {
    return (get().skips[date] ?? []).includes(ritual);
  },
}));

/** Reactive selector: is `ritual` skipped for `date` (default today)? */
export const selectRitualSkipped = (ritual: Ritual, date: string) => (s: RitualSkipState) =>
  (s.skips[date] ?? []).includes(ritual);
