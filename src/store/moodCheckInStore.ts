import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import type { Emotion, MoodCheckIn } from '@/types';
import { createId, todayISO } from '@/utils';

import { useAuthStore } from './authStore';

export interface MoodCheckInInput {
  mood: number;
  emotions: Emotion[];
  energy: number;
  stress: number;
  note?: string;
  cause?: string;
  action?: string;
}

interface MoodCheckInState {
  checkIns: MoodCheckIn[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: MoodCheckInInput) => Promise<void>;
}

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(checkIns: MoodCheckIn[]) {
  void cache.set(StorageKeys.moodCheckIns, checkIns);
}

export const useMoodCheckInStore = create<MoodCheckInState>((set, get) => ({
  checkIns: [],
  loaded: false,

  async load() {
    const cached = await cache.get<MoodCheckIn[]>(StorageKeys.moodCheckIns);
    if (cached) set({ checkIns: cached, loaded: true });
    set({ loaded: true });
  },

  async add(input) {
    const uid = userId();
    const entry: MoodCheckIn = {
      id: createId('mood'),
      userId: uid ?? 'local',
      timestamp: new Date().toISOString(),
      mood: input.mood,
      emotions: input.emotions,
      energy: input.energy,
      stress: input.stress,
      note: input.note?.trim() || undefined,
      cause: input.cause?.trim() || undefined,
      action: input.action?.trim() || undefined,
    };
    const next = [entry, ...get().checkIns];
    set({ checkIns: next });
    persist(next);
  },
}));

let todayCache: { source: MoodCheckIn[]; date: string; result: MoodCheckIn[] } | null = null;
export const selectTodayMoodCheckIns = (s: MoodCheckInState): MoodCheckIn[] => {
  const today = todayISO();
  if (todayCache && todayCache.source === s.checkIns && todayCache.date === today) {
    return todayCache.result;
  }
  const result = s.checkIns.filter((c) => c.timestamp.startsWith(today));
  todayCache = { source: s.checkIns, date: today, result };
  return result;
};
