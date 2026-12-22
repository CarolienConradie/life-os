import { create } from 'zustand';

import { ritualSkipService } from '@/services/ritualSkipService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import {
  confirmedIds,
  hydrateSyncLedger,
  noteDeletedLocally,
  noteDeletedRemotely,
  noteRestored,
  noteSynced,
  reconcileDeletions,
} from '@/services/syncLedger';
import type { RitualSkip } from '@/types';
import { createId, fireCompletionFeedback, todayISO } from '@/utils';

import { commitWrite } from './commitWrite';
import { currentUserId } from './currentUser';
import { loadSlice } from './loadSlice';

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

/** What a skip is filed under, in the outbox and in the sync ledger. */
const keyOf = (date: string, ritual: Ritual) => `${date}#${ritual}`;

type Keyed = { id: string; date: string; ritual: Ritual };

function keyed(skips: Record<string, Ritual[]>): Keyed[] {
  return Object.entries(skips).flatMap(([date, rituals]) =>
    rituals.map((ritual) => ({ id: keyOf(date, ritual), date, ritual })),
  );
}

/**
 * Send a skip change, through the outbox.
 *
 * The natural key is (user, date, ritual), so the queue's `recordId` is that
 * key rather than a row id — the client may never have seen the server's id,
 * and a delete has to be expressible without one.
 */
async function push(kind: 'upsert' | 'delete', ritual: Ritual, date: string): Promise<void> {
  const uid = currentUserId();
  if (!uid || !isSupabaseConfigured) return;

  const record: RitualSkip = {
    id: createId('skip'),
    userId: uid,
    date,
    ritual,
    createdAt: new Date().toISOString(),
  };
  await commitWrite({
    entity: 'ritualSkip',
    kind,
    recordId: keyOf(date, ritual),
    payload: record,
  });
}

/** Both directions, for the engine. */
export async function sendSkip(skip: RitualSkip): Promise<void> {
  await ritualSkipService.upsert(skip);
  // The server has it now, so a list without it means it was undone.
  await hydrateSyncLedger();
  noteSynced('ritualSkip', [keyOf(skip.date, skip.ritual)]);
}

export async function sendUnskip(skip: RitualSkip): Promise<void> {
  await ritualSkipService.remove(skip.userId, skip.date, skip.ritual);
  // Unlike a record's id, this key can come back: the same ritual skipped again
  // on another device. A mark left behind would hide that skip here for good.
  await hydrateSyncLedger();
  noteDeletedRemotely('ritualSkip', keyOf(skip.date, skip.ritual));
}

export const useRitualSkipStore = create<RitualSkipState>((set, get) => ({
  skips: {},
  loaded: false,

  load: () =>
    loadSlice<Record<string, Ritual[]>>({
      cacheKey: StorageKeys.ritualSkips,
      markLoaded: () => set({ loaded: true }),
      paint: (skips) => set({ skips }),
      pull: async (userId) => {
        await hydrateSyncLedger();
        const confirmed = confirmedIds('ritualSkip');
        const rows = await ritualSkipService.list(userId);
        // Both sides are kept, so a skip still waiting to be sent does not
        // vanish, except where the ledger knows better: one the server had and
        // no longer has was undone on another device, and one undone here must
        // not come back while its delete is waiting.
        const { remote, local } = reconcileDeletions<Keyed>(
          'ritualSkip',
          rows.map(({ date, ritual }) => ({ id: keyOf(date, ritual), date, ritual })),
          keyed(get().skips),
          confirmed,
        );
        const skips: Record<string, Ritual[]> = {};
        for (const { date, ritual } of [...local, ...remote]) {
          const rituals = (skips[date] ??= []);
          if (!rituals.includes(ritual)) rituals.push(ritual);
        }
        set({ skips });
        void cache.set(StorageKeys.ritualSkips, skips);
        noteSynced(
          'ritualSkip',
          remote.map((r) => r.id),
        );
      },
    }),

  skip(ritual, date = todayISO()) {
    const current = get().skips[date] ?? [];
    if (current.includes(ritual)) return;
    const next = { ...get().skips, [date]: [...current, ritual] };
    set({ skips: next });
    void cache.set(StorageKeys.ritualSkips, next);
    void fireCompletionFeedback('skipped');
    noteRestored('ritualSkip', keyOf(date, ritual));
    void push('upsert', ritual, date);
  },

  unskip(ritual, date = todayISO()) {
    const current = get().skips[date] ?? [];
    if (!current.includes(ritual)) return;
    const next = { ...get().skips, [date]: current.filter((r) => r !== ritual) };
    set({ skips: next });
    void cache.set(StorageKeys.ritualSkips, next);
    noteDeletedLocally('ritualSkip', keyOf(date, ritual));
    void push('delete', ritual, date);
  },

  isSkipped(ritual, date = todayISO()) {
    return (get().skips[date] ?? []).includes(ritual);
  },
}));

/** Reactive selector: is `ritual` skipped for `date` (default today)? */
export const selectRitualSkipped = (ritual: Ritual, date: string) => (s: RitualSkipState) =>
  (s.skips[date] ?? []).includes(ritual);
