import type { Session } from '@supabase/supabase-js';

import type { UserProfile } from '@/types';

import { mapProfile, profileToRow } from './mappers';
import { isSupabaseConfigured, supabase } from './supabase';

export interface AuthResult {
  session: Session | null;
  profile: UserProfile | null;
}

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

  async getSession(): Promise<Session | null> {
    const { data } = await supabase.auth.getSession();
    return data.session;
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

  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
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

  onAuthStateChange(callback: (session: Session | null) => void) {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      callback(session);
    });
    return () => data.subscription.unsubscribe();
  },
};
