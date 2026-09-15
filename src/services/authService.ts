import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

import type { UserProfile } from '@/types';

import { mapProfile, profileToRow } from './mappers';
import { isConnectivityError } from './pgErrors';
import { isSupabaseConfigured, supabase } from './supabase';

/**
 * Authentication + profile bootstrap.
 *
 * Sign-up provisions a `profiles` row immediately so onboarding always has a
 * record to update. All methods throw on error with a human-readable message;
 * callers (the auth store) surface that to the UI.
 */
export const authService = {
  isConfigured(): boolean {
    return isSupabaseConfigured;
  },

  /**
   * The stored session, and whether its absence is only a lost connection.
   *
   * An access token lasts an hour. Past that, supabase-js has to refresh it
   * before `getSession` returns one — and with no network the refresh fails
   * with a retryable error, returns no session, and leaves the stored session
   * in place. `offline: true` is that case: still signed in, just unreachable.
   */
  async getSession(): Promise<{ session: Session | null; offline: boolean }> {
    const { data, error } = await supabase.auth.getSession();
    return { session: data.session, offline: !data.session && isConnectivityError(error) };
  },

  async signIn(email: string, password: string): Promise<Session> {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('Could not start a session.');
    return data.session;
  },

  async signUp(email: string, password: string, displayName: string): Promise<Session | null> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    });
    if (error) throw new Error(error.message);

    // Provision the profile row (id == auth user id). When email confirmation
    // is enabled there's no session yet, so this best-effort upsert may run on
    // first sign-in instead — `ensureProfile` covers that.
    if (data.user) {
      await supabase.from('profiles').upsert(
        profileToRow({
          id: data.user.id,
          email,
          displayName,
          focusAreas: [],
          preferredRoutineTimes: [],
          habitGoal: 3,
          wellnessPriorities: [],
          onboardingComplete: false,
        }),
      );
    }

    return data.session;
  },

  /**
   * End the session — on this device, whether or not the server hears about it.
   *
   * supabase-js asks the server to revoke the session first and, if that
   * request cannot be sent, returns an error *without* removing the stored
   * session. Offline that meant "Sign out" cleared the app's data while the next
   * launch signed the same account straight back in. With no connection the
   * stored session is removed here instead; the server-side session then simply
   * expires. A refusal the server actually returned is still reported.
   */
  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (!error) return;
    if (!isConnectivityError(error)) throw new Error(error.message);
    // The keys supabase-js itself removes on sign-out.
    const key = (supabase.auth as unknown as { storageKey: string }).storageKey;
    await AsyncStorage.multiRemove([key, `${key}-code-verifier`, `${key}-user`]);
  },

  async fetchProfile(userId: string): Promise<UserProfile | null> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapProfile(data) : null;
  },

  /** Guarantees a profile exists for the signed-in user, creating one if not. */
  async ensureProfile(userId: string, email: string, displayName: string): Promise<UserProfile> {
    const existing = await this.fetchProfile(userId);
    if (existing) return existing;

    const { data, error } = await supabase
      .from('profiles')
      .upsert(
        profileToRow({
          id: userId,
          email,
          displayName: displayName || email.split('@')[0] || 'Friend',
          focusAreas: [],
          preferredRoutineTimes: [],
          habitGoal: 3,
          wellnessPriorities: [],
          onboardingComplete: false,
        }),
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapProfile(data);
  },

  async updateProfile(userId: string, patch: Partial<UserProfile>): Promise<UserProfile> {
    const { data, error } = await supabase
      .from('profiles')
      .update(profileToRow(patch))
      .eq('id', userId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapProfile(data);
  },

  onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      callback(event, session);
    });
    return () => data.subscription.unsubscribe();
  },
};
