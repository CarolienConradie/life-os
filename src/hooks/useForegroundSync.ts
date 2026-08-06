import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { loadAllSlices } from '@/services/dataLoad';
import { syncEngine } from '@/services/syncEngine';
import { useAuthStore } from '@/store/authStore';

/**
 * Converges devices when the app returns to the foreground.
 *
 * While LifeOS is open on two devices, the sync engine's 10s tick keeps both
 * outboxes flowing. But the app is usually *backgrounded* between sessions:
 * its timers are suspended, so a change made on the laptop sits in Supabase
 * until the phone happens to reload. This listener turns every background →
 * foreground transition into a fresh push-then-pull, so the two converge as
 * soon as the phone is picked up again.
 *
 * Ordering matters: flush the local outbox first (force, bypassing backoff),
 * then pull. Pulling first could merge the server's *old* copy over a pending
 * local write's view — every store merges on `updatedAt`, so nothing is lost,
 * but pushing first means the pull sees the freshest remote state.
 */
export function useForegroundSync() {
  const status = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.session?.user.id);
  const running = useRef(false);

  useEffect(() => {
    if (status !== 'authenticated') return;

    let first = true;

    const onActive = async () => {
      // Cold start already pulls in `useBootstrapData`; only re-pull on a real
      // background → foreground transition.
      if (first) {
        first = false;
        return;
      }
      if (!userId || running.current) return;
      running.current = true;
      try {
        await syncEngine.flush(userId, true);
        await loadAllSlices();
      } finally {
        running.current = false;
      }
    };

    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') void onActive();
    });
    return () => sub.remove();
  }, [status, userId]);
}
