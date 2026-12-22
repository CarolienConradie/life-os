import { create } from 'zustand';

import { MOOD_SCALE_MAX } from '@/constants/mood';
import { moodService } from '@/services/moodService';
import { StorageKeys } from '@/services/storage';
import type { Emotion, MoodCheckIn } from '@/types';
import { createId, todayISO, toISODate } from '@/utils';

import { currentUserId } from './currentUser';
import {
  addRecord,
  forgetRecord,
  loadRecords,
  type RecordSlice,
  removeRecords,
} from './recordSync';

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

export const moodRecords: RecordSlice<MoodCheckIn> = {
  entity: 'mood',
  service: () => moodService,
  cacheKey: StorageKeys.moodCheckIns,
  read: () => useMoodCheckInStore.getState().checkIns,
  write: (checkIns) => useMoodCheckInStore.setState({ checkIns }),
  markLoaded: () => useMoodCheckInStore.setState({ loaded: true }),
  newest: 'first',
  shape: (checkIns) =>
    checkIns.map(withLocalDate).sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1)),
};

export const useMoodCheckInStore = create<MoodCheckInState>(() => ({
  checkIns: [],
  loaded: false,

  load: () => loadRecords(moodRecords),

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
    await addRecord(moodRecords, entry);
  },

  forget: (id) => forgetRecord(moodRecords, id),

  remove: (id) => removeRecords(moodRecords, [id]),
}));
