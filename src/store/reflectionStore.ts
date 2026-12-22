import { create } from 'zustand';

import { reflectionService } from '@/services/reflectionService';
import { StorageKeys } from '@/services/storage';
import type { IntentionLived, ISODateString, Reflection } from '@/types';
import { createId, localTimezone, todayISO } from '@/utils';

import { currentUserId } from './currentUser';
import { type EntrySlice, loadEntries, restoreEntry, saveEntry } from './dayEntrySync';

export interface ReflectionInput {
  mood?: number;
  energy?: number;
  intentionLived?: IntentionLived | null;
  wentWell?: string;
  challenged?: string;
  learned?: string;
  gratitude?: string[];
  tomorrowNotes?: string;
  note?: string;
}

interface ReflectionState {
  reflections: Reflection[];
  loaded: boolean;
  load: () => Promise<void>;
  /** Save the reflection for `date` (default today) — see morningStore. */
  saveToday: (input: ReflectionInput, date?: ISODateString) => Promise<void>;
  /** Put back an entry from the conflict log. See `restoreEntry`. */
  restore: (lost: Partial<Reflection>) => Promise<void>;
}

export const reflectionEntries: EntrySlice<Reflection> = {
  entity: 'reflection',
  service: () => reflectionService,
  cacheKey: StorageKeys.reflections,
  read: () => useReflectionStore.getState().reflections,
  write: (reflections) => useReflectionStore.setState({ reflections }),
  markLoaded: () => useReflectionStore.setState({ loaded: true }),
  keyOf: (r) => r.date,
  order: (a, b) => (a.date < b.date ? 1 : -1),
};

export const useReflectionStore = create<ReflectionState>((_set, get) => ({
  reflections: [],
  loaded: false,

  load: () => loadEntries(reflectionEntries),

  async saveToday(input, date) {
    const uid = currentUserId();
    const today = date ?? todayISO();
    const now = new Date().toISOString();
    const existing = get().reflections.find((r) => r.date === today);
    const reflection: Reflection = {
      id: existing?.id ?? createId('refl'),
      userId: uid ?? 'local',
      date: today,
      mood: input.mood ?? existing?.mood,
      energy: input.energy ?? existing?.energy,
      intentionLived: input.intentionLived ?? existing?.intentionLived ?? null,
      wentWell: input.wentWell?.trim() ?? '',
      challenged: input.challenged?.trim() ?? '',
      learned: input.learned?.trim() ?? '',
      gratitude: input.gratitude?.map((g) => g.trim()).filter(Boolean) ?? existing?.gratitude,
      tomorrowNotes: input.tomorrowNotes?.trim() || existing?.tomorrowNotes || undefined,
      note: input.note?.trim() || undefined,
      // Provenance: when this was written and where. `date` says which day it
      // is about; these say when the answer actually happened.
      recordedAt: now,
      timezone: localTimezone(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await saveEntry(reflectionEntries, reflection);
  },

  restore: (lost) => restoreEntry(reflectionEntries, lost),
}));

// Selectors
export const selectReflectionFor = (date: ISODateString) => (s: ReflectionState) =>
  s.reflections.find((r) => r.date === date) ?? null;

export const selectTodayReflection = (s: ReflectionState) =>
  s.reflections.find((r) => r.date === todayISO()) ?? null;
