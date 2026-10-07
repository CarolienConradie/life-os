import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { useAppDayStore } from '@/store/appDayStore';
import { useAuthStore } from '@/store/authStore';

/**
 * Records that the app was open today.
 *
 * The one column in the dataset that exists for days nothing else does. Every
 * adherence rate in the app treats a day with nothing recorded as a day the
 * thing did not happen; this is what makes that readable, because "I was not
 * here at all" and "I was here and did not do it" are different observations
 * and nothing else in the schema can tell them apart.
 *
 * Three triggers, and all three are the same event seen from different angles:
 *
 *   • mount — the cold start, which `useForegroundSync` deliberately skips
 *   • `AppState` 'active' — a background → foreground return
 *   • a change of local day — the app left open past midnight, which
 *     `todayStore` already tracks for exactly this class of problem
 *
 * The store writes at most once per day, so this is cheap to call often: later
 * foregrounds only move `lastOpenAt` locally.
 */
export function useRecordAppOpen(today: string) {
  const authenticated = useAuthStore((s) => s.status) === 'authenticated';

  useEffect(() => {
    if (!authenticated) return;
    const record = () => useAppDayStore.getState().recordOpen();
    record();
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') record();
    });
    return () => sub.remove();
    // `today` is a dependency on purpose: a day boundary crossed while the app
    // stays open is a new day to record, and nothing else would notice.
  }, [authenticated, today]);
}
