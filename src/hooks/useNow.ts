import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * The time, refreshed every `intervalMs` while `enabled` — and at once when the
 * app comes back to the foreground, where a suspended interval would otherwise
 * show the moment it was hidden. Only what reads it redraws; the numbers it
 * drives are computed from timestamps, so a late tick changes nothing but when
 * the screen catches up.
 */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [intervalMs, enabled]);
  return now;
}
