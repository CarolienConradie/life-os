import { DEMO_USER_ID } from '@/constants/demo';

import { useAuthStore } from './authStore';

/**
 * The id every store scopes its rows by.
 *
 * Prefers the live session and falls back to the cached profile, so a store can
 * still identify its owner in the beat before the session is restored — and
 * offline, where there is no session to read.
 *
 * Returns `null` for the demo account. The demo is seeded entirely in memory:
 * it owns no rows on the server, and its id is not a UUID, so every slice that
 * asked Supabase for it got a 400 back — fifteen failed requests on each launch
 * of the demo, drowning out any real error in the console. Returning null here
 * routes the demo down the same path as an unconfigured backend: local only.
 *
 * This was fifteen identical copies of the first two lines, one per store,
 * which is why the demo gate had nowhere to live.
 */
export function currentUserId(): string | null {
  const { session, profile } = useAuthStore.getState();
  const id = session?.user.id ?? profile?.id ?? null;
  return id === DEMO_USER_ID ? null : id;
}
