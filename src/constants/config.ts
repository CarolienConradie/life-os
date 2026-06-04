import Constants from 'expo-constants';

/**
 * Centralised runtime configuration.
 *
 * Supabase credentials are read from public env vars (EXPO_PUBLIC_*) with a
 * fallback to the `extra` block in app.json. Both are safe to ship in a client
 * bundle — the anon key is designed for public use behind row-level security.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;

export const config = {
  supabase: {
    url: process.env.EXPO_PUBLIC_SUPABASE_URL ?? extra.supabaseUrl ?? '',
    anonKey:
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? extra.supabaseAnonKey ?? '',
  },
  app: {
    name: 'LifeOS',
    tagline: 'A personal operating system for intentional living.',
  },
} as const;

export const isSupabaseConfigured =
  config.supabase.url.length > 0 && config.supabase.anonKey.length > 0;
