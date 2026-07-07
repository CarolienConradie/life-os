import Constants from 'expo-constants';

/**
 * Centralised runtime configuration.
 *
 * Supabase credentials are read from public env vars (EXPO_PUBLIC_*) with a
 * fallback to the `extra` block in app.json. Both are safe to ship in a client
 * bundle — the anon key is designed for public use behind row-level security.
 *
 * The app supports a fully local "no backend" mode: with both values empty,
 * `isSupabaseConfigured` is false and every service short-circuits before
 * touching the network. Partial configuration (only one of URL/key present)
 * or a placeholder URL is treated as a *misconfiguration* and refused — it
 * would otherwise silently swallow every write against a fake host.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;

const rawUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? extra.supabaseUrl ?? '';
const rawKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? extra.supabaseAnonKey ?? '';

function isValidSupabaseUrl(u: string): boolean {
  if (!u) return false;
  if (u.includes('placeholder')) return false;
  try {
    const parsed = new URL(u);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

const urlValid = isValidSupabaseUrl(rawUrl);
const keyPresent = rawKey.length > 0;

// Fully unset → intentional local-only mode (fine).
// Both present + valid → configured (fine).
// Anything else → misconfiguration; refuse silently in prod, loudly in dev.
const bothUnset = !rawUrl && !rawKey;
const bothPresent = urlValid && keyPresent;

if (!bothUnset && !bothPresent) {
  const message =
    '[LifeOS] Supabase is misconfigured. Set BOTH EXPO_PUBLIC_SUPABASE_URL ' +
    '(https://…supabase.co) and EXPO_PUBLIC_SUPABASE_ANON_KEY, or leave both ' +
    'unset for local-only mode. Refusing to boot with a partial or placeholder ' +
    'configuration to avoid silent data loss against a fake host.';
  if (__DEV__) {
    throw new Error(message);
  } else {
    // eslint-disable-next-line no-console
    console.error(message);
  }
}

export const config = {
  supabase: {
    url: bothPresent ? rawUrl : '',
    anonKey: bothPresent ? rawKey : '',
  },
  app: {
    name: 'LifeOS',
    tagline: 'A personal operating system for intentional living.',
  },
} as const;

export const isSupabaseConfigured = bothPresent;
