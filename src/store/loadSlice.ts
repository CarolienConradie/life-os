import { cache, type StorageKey } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';

import { currentUserId } from './currentUser';

interface LoadSlice<Cached> {
  cacheKey: StorageKey;
  /** Show what this device already has. */
  paint: (cached: Cached) => void;
  /** Reconcile with the server. Not called signed out, or with no backend. */
  pull: (userId: string) => Promise<void>;
  markLoaded: () => void;
}

/**
 * How every slice loads: paint from the cache, then pull.
 *
 * A pull that fails leaves what was painted. Being offline is not an error to
 * show, and the next load tries again.
 */
export async function loadSlice<Cached>({
  cacheKey,
  paint,
  pull,
  markLoaded,
}: LoadSlice<Cached>): Promise<void> {
  const cached = await cache.get<Cached>(cacheKey);
  if (cached) {
    paint(cached);
    markLoaded();
  }
  const userId = currentUserId();
  if (userId && isSupabaseConfigured) {
    try {
      await pull(userId);
    } catch {
      // Offline, or refused: the local copy stands.
    }
  }
  markLoaded();
}
