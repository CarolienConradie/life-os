jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { DEMO_USER_ID } from '@/constants/demo';
import type { UserProfile } from '@/types';

import { useAuthStore } from './authStore';
import { currentUserId } from './currentUser';

const profile = (id: string) => ({ id, displayName: 'A' }) as UserProfile;

afterEach(() => {
  useAuthStore.setState({ session: null, profile: null });
});

describe('currentUserId', () => {
  it('prefers the live session over the cached profile', () => {
    useAuthStore.setState({
      session: { user: { id: 'session-user' } } as never,
      profile: profile('cached-user'),
    });

    expect(currentUserId()).toBe('session-user');
  });

  it('falls back to the cached profile when the session has not restored yet', () => {
    useAuthStore.setState({ session: null, profile: profile('cached-user') });

    expect(currentUserId()).toBe('cached-user');
  });

  it('is null for the demo account, so no slice asks the server about it', () => {
    // The demo is seeded in memory and owns no rows; its id is not even a UUID,
    // so every store that sent it to Supabase got a 400 straight back.
    useAuthStore.setState({ session: null, profile: profile(DEMO_USER_ID) });

    expect(currentUserId()).toBeNull();
  });

  it('is null when nobody is signed in', () => {
    expect(currentUserId()).toBeNull();
  });
});
