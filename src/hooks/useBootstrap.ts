import { useEffect } from 'react';

import { loadAllSlices } from '@/services/dataLoad';
import { useAuthStore } from '@/store/authStore';

/**
 * Loads data slices once the user is authenticated.
 *
 * The heavy lifting lives in `loadAllSlices` (two waves: eager for the
 * Dashboard's first paint, deferred for everything else). `useForegroundSync`
 * re-runs the same pull whenever the app returns to the foreground, so the
 * phone and the laptop converge on the latest state without a manual refresh.
 */
export function useBootstrapData() {
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    if (status !== 'authenticated') return;
    void loadAllSlices();
  }, [status]);
}
