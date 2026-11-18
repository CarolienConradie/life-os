import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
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
import { IS_DEMO_BUILD } from '@/constants/demo';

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
function createAppClient(): SupabaseClient {
  return createClient(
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
}

/**
 * The public demo build gets no client at all. Local-only mode above still
 * creates one and relies on every caller checking `isSupabaseConfigured` first;
 * the demo is served to strangers, so it does not rely on that. Any use of this
 * stand-in throws, which turns a missed guard into a loud failure in a test or
 * a browser rather than a request.
 */
function refuseInDemo(): SupabaseClient {
  return new Proxy({} as SupabaseClient, {
    get(_target, prop) {
      throw new Error(
        `[LifeOS] The demo build has no Supabase client (something read supabase.${String(prop)}).`,
      );
    },
  });
}

export const supabase = IS_DEMO_BUILD ? refuseInDemo() : createAppClient();

export { isSupabaseConfigured };
