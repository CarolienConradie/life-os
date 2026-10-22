import { Platform } from 'react-native';

import { isSupabaseConfigured } from '@/services/supabase';
import { useSyncQueue } from '@/services/syncQueue';
import type { UiEvent } from '@/types';
import { createId } from '@/utils/id';
import { hasMouse } from '@/utils/pointer';

import { currentUserId } from './currentUser';
import { useSettingsStore } from './settingsStore';

/**
 * How the app itself is used, kept in the account's own `ui_events` (0071):
 * which screens, for how long, and a handful of named taps. It is what will say
 * which features an e-ink device needs, and the number a "Your time in LifeOS"
 * screen hopes to see go down.
 *
 * Never content. A screen is its route name and a tap is a `TapName`, both ids
 * from the app's own code; nothing shown on a screen or typed into one is read.
 * `NAME` is the rule the table checks, so a name that breaks it is dropped here
 * rather than refused there along with the rest of its batch.
 *
 * Recorded only for a real account on a configured backend, while
 * `usageLogging` is on: never in the demo, never signed out. Delivery is the
 * outbox's. Events join one batch op (`syncQueue.append`) that waits a few
 * minutes or until it is full, so a busy morning is a few requests rather than
 * hundreds, and a morning offline arrives when the connection does.
 */

/** Every control whose taps are counted. A closed list, so a name is always one
 *  of these and never something built from what is on screen. */
export type TapName =
  | 'habit.tick'
  | 'routine.step.done'
  | 'routine.step.skip'
  | 'task.capture.line'
  | 'task.capture.form'
  | 'task.capture.palette';

/** The shape `ui_events.name` is held to. */
const NAME = /^[A-Za-z][A-Za-z0-9_.]{0,63}$/;

/** Events to a batch, and how long a batch waits for more before it is sent. */
export const BATCH = { maxItems: 100, holdMs: 5 * 60_000 };

/** The longest one view counts for. A tab left showing for days is not days of
 *  use, and `duration_ms` is an integer. */
const MAX_VIEW_MS = 24 * 60 * 60_000;

/** 'ios' or 'android'; on the web, a phone's or tablet's browser or a laptop's. */
const DEVICE = Platform.OS === 'web' ? (hasMouse ? 'web-desktop' : 'web-touch') : Platform.OS;

function record(event: Pick<UiEvent, 'kind' | 'name' | 'occurredAt' | 'durationMs'>) {
  if (!isSupabaseConfigured || !useSettingsStore.getState().usageLogging) return;
  // Null when signed out, and for the demo.
  const userId = currentUserId();
  if (!userId || !NAME.test(event.name)) return;
  const full: UiEvent = { id: createId(), userId, device: DEVICE, ...event };
  useSyncQueue
    .getState()
    .append('uiEvents', userId, full as unknown as Record<string, unknown>, BATCH);
}

/** A named control was tapped. */
export function logTap(name: TapName) {
  record({ kind: 'tap', name, occurredAt: new Date().toISOString() });
}

/** A screen was in view from `since` (ms since epoch) for `durationMs`. */
function logScreenView(name: string, since: number, durationMs: number) {
  record({
    kind: 'screen_view',
    name,
    occurredAt: new Date(since).toISOString(),
    durationMs: Math.min(Math.max(0, Math.round(durationMs)), MAX_VIEW_MS),
  });
}

/** Make the held batch due, and say whose it is, for a flush to send it. */
export function releaseUsage(): string | null {
  const userId = currentUserId();
  if (userId) useSyncQueue.getState().release('uiEvents', userId);
  return userId;
}

/**
 * Time on screen, one screen at a time.
 *
 * A view is recorded when it ends — at the next screen, or when the app leaves
 * the foreground — stamped with when it began, so a tap falls inside the view
 * of the screen it was made on. Time in the background is not time on screen:
 * a screen left up overnight would otherwise read as a night of use. Coming
 * back starts a new view of the same screen.
 */
export function createScreenTimer(
  onView: (name: string, since: number, durationMs: number) => void = logScreenView,
  now: () => number = Date.now,
) {
  let current: { name: string; since: number } | null = null;
  let away = false;

  function end() {
    if (current && !away) onView(current.name, current.since, now() - current.since);
  }

  return {
    /** The screen in front, whenever navigation settles. The same screen again
     *  — its params changed — is the same view. */
    show(name: string | undefined) {
      if (!name || name === current?.name) return;
      end();
      current = { name, since: now() };
    },
    /** The app left the foreground. */
    pause() {
      end();
      away = true;
    },
    /** The app is back, and the screen it shows is a new view. */
    resume() {
      if (!away) return;
      away = false;
      if (current) current = { name: current.name, since: now() };
    },
  };
}
