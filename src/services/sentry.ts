/**
 * Thin Sentry wrapper.
 *
 * Sentry is *optional*: if `EXPO_PUBLIC_SENTRY_DSN` is unset, every function
 * here is a silent no-op and the SDK is never imported. This keeps the app
 * runnable in Expo Go (where native modules like @sentry/react-native won't
 * link) and lets contributors work without a Sentry project.
 *
 * To enable:
 *   1. `npx expo install @sentry/react-native`
 *   2. Add the config plugin to app.json:
 *        "plugins": ["@sentry/react-native/expo"]
 *   3. Create a dev build: `npx expo prebuild && npx expo run:ios`  (Expo Go
 *      cannot host native crash-reporting; you need a dev build.)
 *   4. Set `EXPO_PUBLIC_SENTRY_DSN` in `.env`.
 *
 * With DSN present, `init()` boots the SDK and `captureException` forwards to
 * it. Without, all calls short-circuit — nothing is imported, nothing crashes.
 *
 * The one thing that is *not* silent is a caught error in development, where
 * the console is the point. In a shipped app it is not a destination: nobody
 * reads it, and `context` carries whatever the failing call was working on —
 * a task's title, a reflection — so printing it there publishes the user's own
 * writing to anyone with DevTools open and buys nothing.
 */
import Constants from 'expo-constants';

const dsn =
  process.env.EXPO_PUBLIC_SENTRY_DSN ??
  (Constants.expoConfig?.extra as Record<string, string> | undefined)?.sentryDsn ??
  '';

export const isSentryEnabled = dsn.length > 0;

// Cached module reference so we require it at most once.
// Typed as any because the package is optional — installing @sentry/react-native
// is left to the user (see file header), and we don't want its types to be a
// hard build requirement.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SentryModule = any;

let Sentry: SentryModule | null = null;

function tryLoad(): SentryModule | null {
  if (!isSentryEnabled) return null;
  if (Sentry) return Sentry;
  try {
    // Dynamic require so the bundler doesn't hard-link the package. If it's
    // not installed (common in dev / Expo Go), we silently degrade.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Sentry = require('@sentry/react-native') as SentryModule;
    return Sentry;
  } catch {
    return null;
  }
}

export function initSentry() {
  const s = tryLoad();
  if (!s) return;
  s.init({
    dsn,
    // Send events in dev only when the user opts in; otherwise dev noise
    // drowns production signal.
    enabled: !__DEV__ || process.env.EXPO_PUBLIC_SENTRY_DEBUG === '1',
    tracesSampleRate: 0.1,
    // Attach release from the app version when Expo provides it.
    release: Constants.expoConfig?.version,
  });
}

export function captureException(error: unknown, context?: Record<string, unknown>) {
  const s = tryLoad();
  if (!s) {
    if (__DEV__) console.error('[LifeOS]', error, context ?? '');
    return;
  }
  s.captureException(error, context ? { extra: context } : undefined);
}

export function setUser(user: { id: string; email?: string } | null) {
  const s = tryLoad();
  if (!s) return;
  s.setUser(user);
}
