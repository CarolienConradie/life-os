import { useEffect } from 'react';

import { loadAllSlices } from '@/services/dataLoad';
import { useAuthStore } from '@/store/authStore';

/**
 * Loads data slices once the user is authenticated — and again when the session
 * changes hands without that status changing: a real account signing in over
 * the demo, which finds the stores the demo seeded emptied (see
 * `registerDemoExit`), or the session arriving for an account opened offline.
 *
 * The heavy lifting lives in `loadAllSlices` (two waves: eager for the
 * Dashboard's first paint, deferred for everything else). `useForegroundSync`
 * re-runs the same pull whenever the app returns to the foreground, so the
 * phone and the laptop converge on the latest state without a manual refresh.
 */
export function useBootstrapData() {
  const status = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.session?.user.id);

  useEffect(() => {
    if (status !== 'authenticated') return;
    void loadAllSlices();
  }, [status, userId]);
}
