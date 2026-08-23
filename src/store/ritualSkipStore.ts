import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import { fireCompletionFeedback, todayISO } from '@/utils';

/**
 * Local, per-day record of rituals the user chose to skip — the morning start
 * and evening reflection. Life happens; a skipped ritual drops off Today's
 * agenda for that date rather than nagging.
 *
 * Deliberately local-only (AsyncStorage cache, no Supabase): a skip is a
 * transient "not today" signal, not data worth syncing. Keyed by ISO date so it
 * naturally resets when the day rolls over.
 */
type Ritual = 'morning' | 'evening';

interface RitualSkipState {
  /** date → set of skipped rituals, e.g. { '2026-07-26': ['morning'] }. */
  skips: Record<string, Ritual[]>;
  loaded: boolean;
  load: () => Promise<void>;
  skip: (ritual: Ritual, date?: string) => void;
  unskip: (ritual: Ritual, date?: string) => void;
  isSkipped: (ritual: Ritual, date?: string) => boolean;
}

export const useRitualSkipStore = create<RitualSkipState>((set, get) => ({
  skips: {},
  loaded: false,

  async load() {
    const cached = await cache.get<Record<string, Ritual[]>>(StorageKeys.ritualSkips);
    set({ skips: cached ?? {}, loaded: true });
  },

  skip(ritual, date = todayISO()) {
    const current = get().skips[date] ?? [];
    if (current.includes(ritual)) return;
    const next = { ...get().skips, [date]: [...current, ritual] };
    set({ skips: next });
    void cache.set(StorageKeys.ritualSkips, next);
    void fireCompletionFeedback('skipped');
  },

  unskip(ritual, date = todayISO()) {
    const current = get().skips[date] ?? [];
    if (!current.includes(ritual)) return;
    const next = { ...get().skips, [date]: current.filter((r) => r !== ritual) };
    set({ skips: next });
    void cache.set(StorageKeys.ritualSkips, next);
  },

  isSkipped(ritual, date = todayISO()) {
    return (get().skips[date] ?? []).includes(ritual);
  },
}));

/** Reactive selector: is `ritual` skipped for `date` (default today)? */
export const selectRitualSkipped = (ritual: Ritual, date: string) => (s: RitualSkipState) =>
  (s.skips[date] ?? []).includes(ritual);
