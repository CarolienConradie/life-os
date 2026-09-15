import { create } from 'zustand';

import { MOOD_SCALE_MAX } from '@/constants/mood';
import { moodService } from '@/services/moodService';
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
import type { Emotion, MoodCheckIn } from '@/types';
import { createId, splitPending, todayISO, toISODate } from '@/utils';

import { currentUserId } from './currentUser';

export interface MoodCheckInInput {
  /** 1–10, matching the morning and evening rituals. */
  mood: number;
  emotions: Emotion[];
  emotionLevels?: Partial<Record<Emotion, number>>;
  /** 1–10, or null when the surface did not ask. Never defaulted. */
  energy?: number | null;
  stress?: number | null;
  note?: string;
  cause?: string;
  action?: string;
}

interface MoodCheckInState {
  checkIns: MoodCheckIn[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: MoodCheckInInput) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Drop a check-in the server has already deleted (a realtime DELETE). Local only. */
  forget: (id: string) => void;
}

function persist(checkIns: MoodCheckIn[]) {
  void cache.set(StorageKeys.moodCheckIns, checkIns);
}

/**
 * Backfills the local `date` on check-ins written before the field existed.
 *
 * Those entries only carried a UTC `timestamp`, and the app compared its UTC
 * prefix against a *local* date — so evening check-ins were filed a day late
 * (and after-midnight ones a day early). Converting the stored instant to its
 * local calendar day recovers the day the user actually meant.
 */
function withLocalDate(entry: MoodCheckIn): MoodCheckIn {
  const dated = entry.date ? entry : { ...entry, date: toISODate(new Date(entry.timestamp)) };
  // A cached row written before migration 0041 carries no scale, and by
  // definition was answered on the five-point one. Stamping it here keeps the
  // repair in one place rather than at every read site.
  return dated.moodScale ? dated : { ...dated, moodScale: 5 };
}

/** Union merge on id, preferring the server copy. Mood rows are append-only —
 *  they're never edited — so there's no last-write-wins field to compare. */
function mergeById(local: MoodCheckIn[], remote: MoodCheckIn[]): MoodCheckIn[] {
  const byId = new Map(local.map((c) => [c.id, c]));
  for (const r of remote) byId.set(r.id, r);
  return [...byId.values()].sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
}

export const useMoodCheckInStore = create<MoodCheckInState>((set, get) => ({
  checkIns: [],
  loaded: false,

  async load() {
    const cached = await cache.get<MoodCheckIn[]>(StorageKeys.moodCheckIns);
    if (cached) {
      const repaired = cached.map(withLocalDate);
      set({ checkIns: repaired, loaded: true });
      // Persist the backfill so the repair runs once, not on every launch.
      if (repaired.some((c, i) => c !== cached[i])) persist(repaired);
    }

    const uid = currentUserId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    await hydrateSyncLedger();
    try {
      // Same shape as tasks: settle deletions in both directions before
      // merging, or a check-in deleted offline comes back on the next pull and
      // one deleted on another device never leaves this one.
      const { remote, local } = reconcileDeletions(
        'mood',
        await moodService.list(uid),
        get().checkIns,
      );
      const { pending } = splitPending(remote, local);
      const merged = mergeById(local, remote);
      set({ checkIns: merged, loaded: true });
      persist(merged);
      noteSynced(
        'mood',
        remote.map((c) => c.id),
      );
      // A check-in whose queued create was lost (set aside, signed out, or
      // written before sign-in) would otherwise exist on this device only.
      enqueueMissingCreates('mood', pending, uid);
    } catch {
      set({ loaded: true });
    }
  },

  async add(input) {
    const uid = currentUserId();
    const now = new Date();
    const entry: MoodCheckIn = {
      id: createId('mood'),
      userId: uid ?? 'local',
      timestamp: now.toISOString(),
      // The local day, not the UTC one — see `withLocalDate`.
      date: todayISO(),
      mood: input.mood,
      // Everything written from here on is on the ritual's ten-point scale.
      // Older rows keep their 5 so the two series stay distinguishable.
      moodScale: MOOD_SCALE_MAX,
      emotions: input.emotions,
      emotionLevels:
        input.emotionLevels && Object.keys(input.emotionLevels).length > 0
          ? input.emotionLevels
          : undefined,
      energy: input.energy ?? null,
      stress: input.stress ?? null,
      note: input.note?.trim() || undefined,
      cause: input.cause?.trim() || undefined,
      action: input.action?.trim() || undefined,
    };
    const next = [entry, ...get().checkIns];
    set({ checkIns: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await moodService.create(entry);
        set({ checkIns: get().checkIns.map((c) => (c.id === entry.id ? saved : c)) });
        persist(get().checkIns);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'mood',
          kind: 'create',
          recordId: entry.id,
          userId: uid,
          payload: entry as unknown as Record<string, unknown>,
        });
      }
    }
  },

  forget(id) {
    noteDeletedRemotely('mood', id);
    if (!get().checkIns.some((c) => c.id === id)) return;
    const next = get().checkIns.filter((c) => c.id !== id);
    set({ checkIns: next });
    persist(next);
  },

  async remove(id) {
    const next = get().checkIns.filter((c) => c.id !== id);
    set({ checkIns: next });
    persist(next);
    // Tombstone first: until the server stops returning this row, a load would
    // otherwise merge it straight back in.
    noteDeletedLocally('mood', id);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      try {
        await moodService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'mood',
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

let todayCache: { source: MoodCheckIn[]; date: string; result: MoodCheckIn[] } | null = null;

/**
 * Today's check-ins, matched on the stored **local** `date`.
 *
 * Previously this compared `timestamp.startsWith(todayISO())` — a UTC string
 * against a local date — which silently misfiled every check-in made outside
 * UTC±0 near a day boundary.
 */
export const selectTodayMoodCheckIns = (s: MoodCheckInState): MoodCheckIn[] => {
  const today = todayISO();
  if (todayCache && todayCache.source === s.checkIns && todayCache.date === today) {
    return todayCache.result;
  }
  const result = s.checkIns.filter((c) => c.date === today);
  todayCache = { source: s.checkIns, date: today, result };
  return result;
};
