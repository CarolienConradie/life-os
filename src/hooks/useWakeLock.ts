import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** Whether the screen is being kept awake: held, not possible here, or not asked. */
export type WakeLockState = 'held' | 'unavailable' | 'off';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
}

/**
 * Keep the screen on while `active` — the routine player in focus mode, where a
 * half-awake person shouldn't have to tap the phone to keep the countdown in
 * view.
 *
 * The Screen Wake Lock API on the web. The browser drops the lock whenever the
 * page is hidden, so it is asked for again each time the page comes back.
 * Where the API is missing, or the browser refuses (Home Screen apps on older
 * iOS have), the state says `unavailable` so the screen can say so rather than
 * promise something it can't keep. The native app has no keep-awake here yet,
 * and says the same.
 */
export function useWakeLock(active: boolean): WakeLockState {
  const [state, setState] = useState<WakeLockState>('off');

  useEffect(() => {
    if (!active) {
      setState('off');
      return;
    }
    const wakeLock =
      Platform.OS === 'web' && typeof navigator !== 'undefined'
        ? (navigator as unknown as NavigatorWithWakeLock).wakeLock
        : undefined;
    if (!wakeLock || typeof document === 'undefined') {
      setState('unavailable');
      return;
    }

    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await wakeLock.request('screen');
        if (cancelled) {
          void next.release();
          return;
        }
        sentinel = next;
        setState('held');
        next.addEventListener('release', () => {
          if (!cancelled) setState('off');
        });
      } catch {
        // Refused — low battery, a policy, a browser that has the API and
        // won't use it. Said, not hidden.
        if (!cancelled) setState('unavailable');
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) {
        void request();
      }
    };

    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (sentinel && !sentinel.released) void sentinel.release();
    };
  }, [active]);

  return state;
}
