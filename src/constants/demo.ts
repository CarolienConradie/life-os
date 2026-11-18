/**
 * The demo account's id.
 *
 * Lives here rather than in `utils/demoSeed` so the stores can recognise the
 * demo user without importing ninety days of fixture data — and so the one
 * place that decides "is this a real account?" is a constant, not a string
 * repeated across the store layer.
 */
export const DEMO_USER_ID = 'demo-user-000';

/**
 * Which build this is, decided when the bundle is built rather than at run time.
 *
 * LifeOS ships as two web builds from one codebase:
 *
 *   - The app (`npm run build:web`): Supabase accounts and sync, for the owner
 *     and the people they invite. There is no open sign-up.
 *   - The public demo (`npm run build:web:demo`, EXPO_PUBLIC_DEMO=1): no
 *     account and no backend at all. It opens straight into the seeded demo,
 *     keeps everything in memory on the device, and never creates a Supabase
 *     client — `constants/config` treats Supabase as unset whatever the
 *     environment says, and `services/supabase` hands out a client that throws
 *     on any use.
 *
 * babel-preset-expo inlines `process.env.EXPO_PUBLIC_*` when it builds the
 * bundle, and only recognises that exact spelling. Read the variable through a
 * destructure or an alias and the demo build would silently ship as the app.
 */
export const IS_DEMO_BUILD = process.env.EXPO_PUBLIC_DEMO === '1';

/** The strip across the top of every screen in the demo build. */
export const DEMO_BANNER_TEXT = 'Demo — nothing here is saved to an account.';

/** Shown wherever the app used to offer sign-up. */
export const INVITE_ONLY_MESSAGE =
  'LifeOS is invite-only, so there is no sign-up. If you have been invited, sign in with that account.';

/** Where the plain-language summaries would be, in the demo build. */
export const AI_OFF_IN_DEMO_MESSAGE =
  'Plain-language summaries are off in the demo. They need an account and a language model, and the demo has neither — the computed findings are all here.';
