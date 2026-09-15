import type { Session } from '@supabase/supabase-js';

import { DEMO_USER_ID } from '@/constants/demo';
import { cache, StorageKeys } from '@/services/storage';
import type { UserProfile } from '@/types';

/**
 * Opening the app with no network. Local-first means the day's data is on the
 * device, so being offline must not decide whether the user can reach it.
 */

const mockStart = jest.fn();
jest.mock('@/services/syncEngine', () => ({
  syncEngine: {
    start: (...a: unknown[]) => mockStart(...a),
    stop: jest.fn(),
    flush: jest.fn(),
  },
}));
jest.mock('@/services/sentry', () => ({ setUser: jest.fn(), captureException: jest.fn() }));

const mockGetSession = jest.fn();
const mockEnsureProfile = jest.fn();
let mockAuthListener: ((event: string, session: Session | null) => void) | null = null;
jest.mock('@/services/authService', () => ({
  authService: {
    isConfigured: () => true,
    getSession: (...a: unknown[]) => mockGetSession(...a),
    ensureProfile: (...a: unknown[]) => mockEnsureProfile(...a),
    onAuthStateChange: (cb: (event: string, session: Session | null) => void) => {
      mockAuthListener = cb;
      return () => {};
    },
    signOut: (...a: unknown[]) => mockSignOutRequest(...a),
  },
}));
const mockSignOutRequest = jest.fn();

// Imported after the mocks: the store binds its collaborators at module load.
import { useAuthStore } from './authStore';

const UID = '11111111-1111-4111-8111-111111111111';
const session = { user: { id: UID, email: 'a@b.co', user_metadata: {} } } as unknown as Session;
const profile = { id: UID, email: 'a@b.co', displayName: 'A' } as UserProfile;

beforeEach(async () => {
  jest.useRealTimers();
  mockStart.mockReset();
  mockGetSession.mockReset();
  mockEnsureProfile.mockReset();
  mockAuthListener = null;
  await cache.clearAll();
  useAuthStore.setState({ status: 'initializing', session: null, profile: null, error: null });
});

describe('cold start without a connection', () => {
  it('starts syncing even when the profile cannot be fetched', async () => {
    mockGetSession.mockResolvedValue({ session, offline: false });
    mockEnsureProfile.mockRejectedValue(new TypeError('Network request failed'));

    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(mockStart).toHaveBeenCalledWith(UID);
  });

  it('opens signed in from the cached profile when the session cannot be refreshed', async () => {
    await cache.set(StorageKeys.profile, profile);
    mockGetSession.mockResolvedValue({ session: null, offline: true });

    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', profile });
    expect(mockStart).toHaveBeenCalledWith(UID);
  });

  it('does not keep the user on the splash screen while the refresh retries', async () => {
    jest.useFakeTimers();
    await cache.set(StorageKeys.profile, profile);
    mockGetSession.mockReturnValue(new Promise(() => {})); // supabase-js retrying for ~25s

    void useAuthStore.getState().initialize();
    await jest.advanceTimersByTimeAsync(3_000);

    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('hands over to the real session when it arrives after opening offline', async () => {
    jest.useFakeTimers();
    await cache.set(StorageKeys.profile, profile);
    let resolve!: (v: unknown) => void;
    mockGetSession.mockReturnValue(new Promise((r) => (resolve = r)));
    mockEnsureProfile.mockResolvedValue(profile);

    const done = useAuthStore.getState().initialize();
    await jest.advanceTimersByTimeAsync(3_000);
    resolve({ session, offline: false });
    await done;

    expect(mockEnsureProfile).toHaveBeenCalled();
    expect(useAuthStore.getState().session).toBe(session);
  });

  it('still shows sign-in when the session is genuinely gone', async () => {
    await cache.set(StorageKeys.profile, profile);
    mockGetSession.mockResolvedValue({ session: null, offline: false });

    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });

  it('never reopens the demo as a signed-in account', async () => {
    await cache.set(StorageKeys.profile, { ...profile, id: DEMO_USER_ID });
    mockGetSession.mockResolvedValue({ session: null, offline: true });

    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });

  it('ignores the empty initial auth event supabase-js sends while offline', async () => {
    await cache.set(StorageKeys.profile, profile);
    mockGetSession.mockResolvedValue({ session: null, offline: true });
    await useAuthStore.getState().initialize();

    mockAuthListener?.('INITIAL_SESSION', null);

    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(await cache.get(StorageKeys.profile)).toMatchObject({ id: UID });
  });

  it('sign-out never rejects into the screen that called it', async () => {
    mockSignOutRequest.mockRejectedValue(new Error('boom'));
    useAuthStore.setState({ status: 'authenticated', session, profile });

    await expect(useAuthStore.getState().signOut()).resolves.toBeUndefined();

    expect(useAuthStore.getState()).toMatchObject({ status: 'unauthenticated', busy: false });
  });

  it('signs out on a real sign-out event', async () => {
    mockGetSession.mockResolvedValue({ session, offline: false });
    mockEnsureProfile.mockResolvedValue(profile);
    await useAuthStore.getState().initialize();

    mockAuthListener?.('SIGNED_OUT', null);

    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });
});
