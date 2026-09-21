import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

// Hermes has no URL/URLSearchParams, which supabase-js needs to build every
// request. A browser has had both for a decade, so on web this is ~200KB of
// source shipped to replace what is already there — and Metro emits one
// bundle, so an unconditional top-level import is in it whatever the platform.
// A `require` behind the check is not.
if (Platform.OS !== 'web') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('react-native-url-polyfill/auto');
}

import { config, isSupabaseConfigured } from '@/constants/config';

/**
 * Supabase client configured for React Native:
 *  - AsyncStorage persists the auth session across launches
 *  - autoRefreshToken keeps it alive
 *  - detectSessionInUrl is disabled (no browser redirect on native)
 *
 * Intentionally untyped at the query layer: our domain types + `mappers.ts`
 * provide the type safety, and the explicit row shapes in `types/database.ts`
 * document the wire format. Typing the client itself would mean a `Database`
 * generic in the shape supabase-js expects — Views, Functions, Enums and a
 * Relationships list per table — and payloads built to satisfy it; worth doing,
 * but it is a change to every service, not a type alias.
 *
 * If credentials are absent the app still boots in a degraded "local only"
 * mode — every service guards on `isSupabaseConfigured` so the UI can be
 * explored without a backend.
 */
/**
 * When unconfigured we still return a client — the app is designed to boot
 * in a fully local mode — but every service call is gated on
 * `isSupabaseConfigured`, so the placeholder host below is never actually hit.
 * The URL is deliberately reserved (RFC 2606 `.invalid`) so DNS + type-checkers
 * both make the intent explicit and any accidental call fails fast rather than
 * escaping to a live host.
 */
export const supabase = createClient(
  config.supabase.url || 'https://unconfigured.invalid',
  config.supabase.anonKey || 'unconfigured',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

export { isSupabaseConfigured };
