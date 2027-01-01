import { create } from 'zustand';

import { healthService } from '@/services/healthService';
import { cache, StorageKeys } from '@/services/storage';
import type { HealthDay, ISODateString } from '@/types';

import { loadSlice } from './loadSlice';

/**
 * What Apple Health knew about each day.
 *
 * Read-only here: the phone sends it straight to the server (docs/health.md),
 * so there is never a local edit to merge and a pull replaces what was held.
 */
interface HealthState {
  days: Record<ISODateString, HealthDay>;
  loaded: boolean;
  load: () => Promise<void>;
}

export const useHealthStore = create<HealthState>((set) => ({
  days: {},
  loaded: false,

  load: () =>
    loadSlice<Record<ISODateString, HealthDay>>({
      cacheKey: StorageKeys.health,
      markLoaded: () => set({ loaded: true }),
      paint: (days) => set({ days }),
      pull: async (userId) => {
        const rows = await healthService.list(userId);
        const days = Object.fromEntries(rows.map((day) => [day.date, day]));
        set({ days });
        void cache.set(StorageKeys.health, days);
      },
    }),
}));
