import Constants from 'expo-constants';

import { IS_DEMO_BUILD } from './demo';

/**
 * Centralised runtime configuration.
 *
 * Supabase credentials are read from public env vars (EXPO_PUBLIC_*) with a
 * fallback to the `extra` block in app.json. Both are safe to ship in a client
 * bundle: the anon key is designed for public use behind row-level security.
 *
 * The app supports a fully local "no backend" mode: with both values empty,
 * `isSupabaseConfigured` is false and every service short-circuits before
 * touching the network. The placeholders `.env.example` ships with count as
 * empty, so copying that file and not editing it gives local-only mode rather
 * than a working-looking app writing to a host that does not exist. Partial
 * configuration (only one of URL/key present) is a *misconfiguration* and is
 * refused: it would otherwise silently swallow every write.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;

/**
 * The values `.env.example` ships with, and anything shaped like them.
 *
 * `cp .env.example .env` is the documented first step and the credentials are
 * optional, so a great many people will run with the file exactly as copied.
 * Left alone, `https://your-project-ref.supabase.co` is a perfectly valid https
 * URL with a non-empty host: the app would call it "configured" and send every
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

// The public demo build has no backend, whatever the environment it was built
// in: a `.env` left on the machine, or variables copied across from the app's
// hosting project, must not connect it to a real one. Unset is local-only mode,
// which every service already short-circuits on.
const rawUrl = IS_DEMO_BUILD
  ? ''
  : unlessPlaceholder(process.env.EXPO_PUBLIC_SUPABASE_URL ?? extra.supabaseUrl ?? '');
const rawKey = IS_DEMO_BUILD
  ? ''
  : unlessPlaceholder(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? extra.supabaseAnonKey ?? '');

/** localhost / 127.0.0.1 / ::1: the only hosts allowed to speak plain http. */
function isLoopback(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

/**
 * https everywhere, except a loopback host.
 *
 * The exception exists for one specific, documented workflow: `supabase start`
 * runs the whole stack in Docker and serves it over **http** on 127.0.0.1.
 * Requiring https outright meant the app could not be pointed at a local stack
 * at all, so anything needing a real backend: two devices racing an edit, the
 * conflict log, row-level security in a browser: could only be exercised
 * against a hosted project with real data in it. That is a bad place to have to
 * test, and it is why those paths went unexercised.
 *
 * It cannot weaken production: a hosted Supabase URL is never loopback, so a
 * typo or a downgraded link still fails this check exactly as before.
 */
function isValidSupabaseUrl(u: string): boolean {
  if (!u) return false;
  try {
    const parsed = new URL(u);
    if (!parsed.hostname) return false;
    if (parsed.protocol === 'https:') return true;
    return parsed.protocol === 'http:' && isLoopback(parsed.hostname);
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
    '(https://…supabase.co, or http://127.0.0.1:… for a local `supabase start` ' +
    'stack) and EXPO_PUBLIC_SUPABASE_ANON_KEY, or leave both ' +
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
  /** The VAPID public key a browser subscribes to push with (its private half
   *  is a Supabase secret). Empty: push is off and the app says so. */
  push: {
    vapidPublicKey: IS_DEMO_BUILD ? '' : (process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? ''),
  },
  app: {
    name: 'LifeOS',
    tagline: 'Tasks, habits, routines and a short daily check-in, in one place.',
  },
} as const;

export const isSupabaseConfigured = bothPresent;
