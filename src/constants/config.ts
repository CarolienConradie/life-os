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
 * touching the network. The placeholders `.env.example` ships with count as
 * empty, so copying that file and not editing it gives local-only mode rather
 * than a working-looking app writing to a host that does not exist. Partial
 * configuration (only one of URL/key present) is a *misconfiguration* and is
 * refused — it would otherwise silently swallow every write.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;

/**
 * The values `.env.example` ships with, and anything shaped like them.
 *
 * `cp .env.example .env` is the documented first step and the credentials are
 * optional, so a great many people will run with the file exactly as copied.
 * Left alone, `https://your-project-ref.supabase.co` is a perfectly valid https
 * URL with a non-empty host — the app would call it "configured" and send every
 * write to a host that does not exist, which is the silent data loss the checks
 * below exist to prevent. An unedited placeholder means "no backend yet".
 */
function isPlaceholder(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (!v) return false;
  if (v.includes('placeholder')) return true;
  if (v.startsWith('your-') || v.startsWith('your_')) return true;
  try {
    return new URL(v).hostname.startsWith('your-');
  } catch {
    return false;
  }
}

const unlessPlaceholder = (value: string) => (isPlaceholder(value) ? '' : value);

const rawUrl = unlessPlaceholder(process.env.EXPO_PUBLIC_SUPABASE_URL ?? extra.supabaseUrl ?? '');
const rawKey = unlessPlaceholder(
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? extra.supabaseAnonKey ?? '',
);

function isValidSupabaseUrl(u: string): boolean {
  if (!u) return false;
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
