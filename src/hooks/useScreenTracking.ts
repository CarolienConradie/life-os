import { useNavigationContainerRef } from '@react-navigation/native';
import { useCallback, useEffect, useMemo } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { syncEngine } from '@/services/syncEngine';
import { createScreenTimer, releaseUsage } from '@/store/usageLog';

/**
 * Times each screen for the usage log (see `usageLog`), and returns what
 * `NavigationContainer` needs for it: a ref to ask which screen is in front,
 * and the two moments to ask — when navigation is first ready, and after every
 * change.
 *
 * Leaving the foreground ends the view on screen and sends the batch being
 * held, rather than leaving it for whenever the app is next opened.
 */
export function useScreenTracking() {
  const ref = useNavigationContainerRef();
  const timer = useMemo(() => createScreenTimer(), []);

  useEffect(() => {
    // Opened behind another tab: nothing is on screen until it comes forward.
    if (AppState.currentState === 'background') timer.pause();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        timer.resume();
        return;
      }
      timer.pause();
      if (state !== 'background') return;
      const userId = releaseUsage();
      if (userId) void syncEngine.flush(userId);
    });
    return () => sub.remove();
  }, [timer]);

  const onRouteChange = useCallback(() => timer.show(ref.getCurrentRoute()?.name), [ref, timer]);

  return { ref, onReady: onRouteChange, onStateChange: onRouteChange };
}
