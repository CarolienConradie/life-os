import { useCallback, useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

/**
 * How long a form has been open and in front of the person — or null when that
 * number would not mean what it says.
 *
 * Starts on mount. Returns null from `elapsed()` once the app has left the
 * foreground at any point since, because from then on the elapsed time is time
 * the phone spent in a pocket rather than time spent answering. A null is an
 * honest "unknown"; a forty-minute duration for a thirty-second check-in is a
 * wrong number that looks like a right one.
 *
 * Deliberately records raw time and nothing else. Whether a duration is
 * implausibly long, or fast enough to suggest the questions were not read, is
 * decided in the analysis (`utils/analytics/responseQuality.ts`), where the rule
 * can be changed and rerun over everything already collected. A rule applied at
 * capture time destroys the data it disagrees with.
 */
export function useAnswerTimer(): () => number | null {
  const startedAt = useRef(Date.now());
  const interrupted = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') interrupted.current = true;
    });
    return () => sub.remove();
  }, []);

  return useCallback(
    () => (interrupted.current ? null : Math.max(0, Date.now() - startedAt.current)),
    [],
  );
}
