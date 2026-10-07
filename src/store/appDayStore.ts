import { create } from 'zustand';

import { appDayService } from '@/services/appDayService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import type { AppDay, ISODateString } from '@/types';
import { todayISO } from '@/utils';

import { commitWrite } from './commitWrite';
import { currentUserId } from './currentUser';

/**
 * What the app knows about each date apart from its content.
 *
 * Two facts, and they answer the question every adherence rate in the app
 * silently assumes an answer to: a day with nothing recorded is read as a day
 * the thing did not happen, and until now nothing could tell that apart from a
 * day the app was never opened.
 *
 *   • **Opens** are recorded automatically on every foreground. They exist for
 *     days nothing else does, which is the whole point.
 *   • **Closing a day** is a recorded decision — "I have looked at yesterday and
 *     there is nothing more to log for it" — offered the morning after, never
 *     prompted during a day still being lived.
 *
 * Fills forward only. Nothing can reconstruct whether the app was opened last
 * Tuesday, so this store is useful from the day it ships and not before.
 */
interface AppDayState {
  /** date → what is known about it. */
  days: Record<ISODateString, AppDay>;
  loaded: boolean;
  load: () => Promise<void>;
  /** Record a foreground. Cheap and idempotent; called on every app open. */
  recordOpen: (date?: ISODateString) => void;
  closeDay: (date: ISODateString) => void;
  reopenDay: (date: ISODateString) => void;
}

/** Merge one day's facts the way the server does: earliest open, latest open,
 *  earliest closing. Applied locally so an offline device converges on the same
 *  row it would have got from the function. */
function merge(current: AppDay | undefined, next: AppDay): AppDay {
  const earliest = (a?: string, b?: string) => (!a ? b : !b ? a : a < b ? a : b);
  const latest = (a?: string, b?: string) => (!a ? b : !b ? a : a > b ? a : b);
  return {
    date: next.date,
    ...(earliest(current?.firstOpenAt, next.firstOpenAt) && {
      firstOpenAt: earliest(current?.firstOpenAt, next.firstOpenAt),
    }),
    ...(latest(current?.lastOpenAt, next.lastOpenAt) && {
      lastOpenAt: latest(current?.lastOpenAt, next.lastOpenAt),
    }),
    ...(earliest(current?.closedAt, next.closedAt) && {
      closedAt: earliest(current?.closedAt, next.closedAt),
    }),
  };
}

export const useAppDayStore = create<AppDayState>((set, get) => ({
  days: {},
  loaded: false,

  async load() {
    const cached = await cache.get<Record<ISODateString, AppDay>>(StorageKeys.appDays);
    if (cached) set({ days: cached, loaded: true });

    const uid = currentUserId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    try {
      const remote = await appDayService.list(uid);
      // Merged, not replaced, and with the same rule the server uses: a local
      // open that has not flushed yet must survive the pull that would
      // otherwise overwrite it with the server's older view of the day.
      const days = { ...get().days };
      for (const row of remote) days[row.date] = merge(days[row.date], row);
      set({ days, loaded: true });
      void cache.set(StorageKeys.appDays, days);
    } catch {
      set({ loaded: true });
    }
  },

  recordOpen(date = todayISO()) {
    const at = new Date().toISOString();
    const existing = get().days[date];
    // One write per day is enough to answer "was the app here". Re-recording
    // every foreground would queue an op on every tab switch for a fact already
    // established, so the later opens only move `lastOpenAt` locally.
    const alreadyOpened = !!existing?.firstOpenAt;
    const next = merge(existing, { date, firstOpenAt: at, lastOpenAt: at });
    set({ days: { ...get().days, [date]: next } });
    void cache.set(StorageKeys.appDays, { ...get().days, [date]: next });
    if (alreadyOpened) return;
    void commitWrite({
      entity: 'appDay',
      kind: 'upsert',
      recordId: date,
      payload: { date, at },
      send: () => appDayService.recordOpen(date, at),
    });
  },

  closeDay(date) {
    if (get().days[date]?.closedAt) return;
    const at = new Date().toISOString();
    const next = merge(get().days[date], { date, closedAt: at });
    const days = { ...get().days, [date]: next };
    set({ days });
    void cache.set(StorageKeys.appDays, days);
    void commitWrite({
      entity: 'appDay',
      kind: 'update',
      recordId: date,
      payload: { date, at },
      send: () => appDayService.close(date, at),
    });
  },

  reopenDay(date) {
    const existing = get().days[date];
    if (!existing?.closedAt) return;
    const { closedAt: _dropped, ...rest } = existing;
    const days = { ...get().days, [date]: rest };
    set({ days });
    void cache.set(StorageKeys.appDays, days);
    void commitWrite({
      entity: 'appDay',
      kind: 'delete',
      recordId: date,
      payload: { date },
      send: () => appDayService.reopen(date),
    });
  },
}));

/** Reactive selector: did the person record that `date` had nothing to log? */
export const selectDayClosed = (date: ISODateString) => (s: AppDayState) =>
  !!s.days[date]?.closedAt;
