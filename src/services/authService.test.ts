import AsyncStorage from '@react-native-async-storage/async-storage';

const mockSignOut = jest.fn();
jest.mock('./supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      storageKey: 'sb-ref-auth-token',
      signOut: (...a: unknown[]) => mockSignOut(...a),
    },
  },
}));

import { authService } from './authService';

const KEYS = ['sb-ref-auth-token', 'sb-ref-auth-token-code-verifier', 'sb-ref-auth-token-user'];

beforeEach(async () => {
  mockSignOut.mockReset();
  await AsyncStorage.clear();
  await AsyncStorage.multiSet(KEYS.map((k) => [k, '{"access_token":"x"}']));
});

describe('authService.signOut', () => {
  it('ends the session on this device even with no connection', async () => {
    // supabase-js keeps the stored session when its sign-out request fails, so
    // the next launch would quietly sign the user back in.
    mockSignOut.mockResolvedValue({
      error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch' },
    });

    await expect(authService.signOut()).resolves.toBeUndefined();

    expect(await AsyncStorage.multiGet(KEYS)).toEqual(KEYS.map((k) => [k, null]));
  });

  it('still reports a sign-out the server refused', async () => {
    mockSignOut.mockResolvedValue({ error: { name: 'AuthApiError', message: 'boom' } });

    await expect(authService.signOut()).rejects.toThrow('boom');
  });
});
