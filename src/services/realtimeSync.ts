import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';

import { isSupabaseConfigured, supabase } from '@/services/supabase';
import { useAppDayStore } from '@/store/appDayStore';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useDayContextStore } from '@/store/dayContextStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useHealthStore } from '@/store/healthStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';

/**
 * Realtime convergence for devices that are open at the same time.
 *
 * The sync engine's outbox covers *writes* (with a 10s tick + a foreground
 * re-pull), but a change made on the laptop only reaches the phone when the
 * phone pulls. While both are open, this channel streams Postgres changes for
 * the tables the app loads, so the other device updates within a beat instead
 * of on the next background→foreground transition.
 *
 * The server does the scoping twice over: the owner RLS policies
 * (`auth.uid() = user_id`) decide which events are even delivered, and the
 * subscription adds a `user_id=eq.<me>` filter as defense in depth. Rows are
 * never applied from the raw payload: the event just triggers the entity's
 * normal `load()`, which runs the same last-write-wins merge every other pull
 * uses, so this cannot clobber a fresher local edit.
 *
 * Table → handler map only covers slices `loadAllSlices` actually pulls.
 * Wellbeing/cycle/goals are retired and not loaded, so no events are needed.
 */

interface TableHandler {
  reload: () => Promise<void> | void;
  /** The row is already gone from the server: remove it here and nowhere else.
   *  The stores' user-facing `remove` would send a second delete (and queue one
   *  while offline) for a row that no longer exists. */
  remove: (id: string) => Promise<void> | void;
}

const HANDLERS: Record<string, TableHandler> = {
  tasks: {
    reload: () => void useTasksStore.getState().load(),
    remove: (id) => useTasksStore.getState().forget(id),
  },
  habits: {
    reload: () => void useHabitsStore.getState().load(),
    remove: (id) => useHabitsStore.getState().forget(id),
  },
  routines: {
    reload: () => void useRoutinesStore.getState().load(),
    remove: (id) => useRoutinesStore.getState().forget(id),
  },
  mood_check_ins: {
    reload: () => void useMoodCheckInStore.getState().load(),
    remove: (id) => useMoodCheckInStore.getState().forget(id),
  },
  // One-row-per-day tables are upsert-only: a DELETE just re-pulls.
  morning_entries: {
    reload: () => void useMorningStore.getState().load(),
    remove: () => void useMorningStore.getState().load(),
  },
  reflections: {
    reload: () => void useReflectionStore.getState().load(),
    remove: () => void useReflectionStore.getState().load(),
  },
  daily_state_checkins: {
    reload: () => void useDailyStateStore.getState().load(),
    remove: () => void useDailyStateStore.getState().load(),
  },
  ritual_skips: {
    reload: () => void useRitualSkipStore.getState().load(),
    // A skip undone elsewhere is a DELETE. The re-pull takes it off here too:
    // the ledger knows the server had it.
    remove: () => void useRitualSkipStore.getState().load(),
  },
  day_context: {
    reload: () => void useDayContextStore.getState().load(),
    remove: (id) => useDayContextStore.getState().forget(id),
  },
  app_days: {
    reload: () => void useAppDayStore.getState().load(),
    // Rows here are never deleted: reopening a day nulls a column. A DELETE can
    // only be an account wipe, and a re-pull is the right answer to it.
    remove: () => void useAppDayStore.getState().load(),
  },
  health_days: {
    // The phone just sent something, or Settings cleared it.
    reload: () => void useHealthStore.getState().load(),
    remove: () => void useHealthStore.getState().load(),
  },
};

/** Trailing debounce so a bulk write (e.g. `completeMany`) collapses into one
 *  reload instead of N sequential refetches. DELETE is applied immediately. */
export const RELOAD_DEBOUNCE_MS = 300;
const reloadTimers = new Map<string, ReturnType<typeof setTimeout>>();

function debouncedReload(table: string, reload: () => Promise<void> | void) {
  const existing = reloadTimers.get(table);
  if (existing) clearTimeout(existing);
  reloadTimers.set(
    table,
    setTimeout(() => {
      reloadTimers.delete(table);
      void reload();
    }, RELOAD_DEBOUNCE_MS),
  );
}

/** Applies one Postgres change event to a table's store handler. Exported for
 *  tests; wired to a Supabase channel by `startRealtime`. */
export function handleChange(
  table: string,
  handler: TableHandler,
  payload: RealtimePostgresChangesPayload<Record<string, unknown>>,
) {
  if (payload.eventType === 'DELETE') {
    const id = (payload.old as { id?: string } | null)?.id;
    if (id) void handler.remove(id);
    return;
  }
  debouncedReload(table, handler.reload);
}

type RealtimeChannel = ReturnType<typeof supabase.channel>;

let active: RealtimeChannel | null = null;

/**
 * Subscribe to Postgres changes for the current user's tables. Idempotent:
 * calling twice drops the previous channel first. No-op when Supabase isn't
 * configured (the app's degraded local-only mode).
 */
export function startRealtime(userId: string): void {
  if (!isSupabaseConfigured) return;
  stopRealtime();

  const channel = supabase.channel('lifeos-realtime');
  for (const [table, handler] of Object.entries(HANDLERS)) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` },
      (payload) =>
        handleChange(
          table,
          handler,
          payload as RealtimePostgresChangesPayload<Record<string, unknown>>,
        ),
    );
  }
  channel.subscribe();
  active = channel;
}

export function stopRealtime(): void {
  if (active) {
    void supabase.removeChannel(active);
    active = null;
  }
  for (const handle of reloadTimers.values()) clearTimeout(handle);
  reloadTimers.clear();
}
