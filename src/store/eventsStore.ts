import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import type { ISODateString, ISODateTimeString } from '@/types';
import { createId } from '@/utils';

export interface DayEvent {
  id: string;
  date: ISODateString;
  title: string;
  createdAt: ISODateTimeString;
}

interface EventsState {
  events: DayEvent[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (date: ISODateString, title: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

function persist(events: DayEvent[]) {
  void cache.set(StorageKeys.events, events);
}

export const useEventsStore = create<EventsState>((set, get) => ({
  events: [],
  loaded: false,

  async load() {
    const cached = await cache.get<DayEvent[]>(StorageKeys.events);
    if (cached) set({ events: cached, loaded: true });
    set({ loaded: true });
  },

  async add(date, title) {
    const entry: DayEvent = {
      id: createId('evt'),
      date,
      title: title.trim(),
      createdAt: new Date().toISOString(),
    };
    const next = [...get().events, entry];
    set({ events: next });
    persist(next);
  },

  async remove(id) {
    const next = get().events.filter((e) => e.id !== id);
    set({ events: next });
    persist(next);
  },
}));
