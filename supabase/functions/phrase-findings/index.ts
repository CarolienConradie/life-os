// Supabase Edge Function — plain-language phrasing of already-computed findings.
//
// ── Why this exists as a function rather than a fetch from the app ──────────
//
// LifeOS ships as a static PWA. Anything the client holds is public: a Gemini
// key in the bundle is a key on the internet, billable by whoever finds it. The
// Supabase anon key is fine there because row-level security makes it safe by
// design; a provider API key has no such property. So the key lives here, in
// function secrets, and the client never sees it.
//
// ── What this function is allowed to receive ────────────────────────────────
//
// Finished sentences, and nothing else. No check-ins, no tasks, no routines, no
// dates, no identifiers, nothing the user wrote. The instruction the model gets
// is this function's own (supabase/functions/_shared/phrasingRules.ts), never one
// from the request, and the reply must pass the same verifier the app runs.
//
// The handling itself — auth, size limits, the per-user daily allowance, the
// verifier — lives in ../_shared/phraseFindingsHandler.ts, where the app's Jest
// suite tests it. This file only supplies the environment.
//
// Deploy:
//   supabase secrets set GEMINI_API_KEY=...
//   supabase db push              # migration 0046 creates the daily allowance
//   supabase functions deploy phrase-findings
//
// Optional secrets:
//   GEMINI_MODEL=gemini-2.5-flash            (default)
//   PHRASING_DAILY_LIMIT=30                  paragraphs per user per day
//   PHRASING_ALLOWED_ORIGINS=https://a,https://b   browser origins allowed
//
// Without it deployed the feature simply stays off and the app is unchanged.

import { handlePhraseFindings } from '../_shared/phraseFindingsHandler.ts';

// Both production addresses. `carolien-lifeos.vercel.app` is the canonical one
// from 2026-09-21; the old one keeps working side by side until every device
// has synced from it (browser storage is per address, so a redirect before then
// would strand unsynced changes). Drop it when the redirect goes in.
const DEFAULT_ORIGINS = [
  'https://carolien-lifeos.vercel.app',
  'https://planner-app-lake-beta.vercel.app',
  'http://localhost:8081',
  'http://localhost:19006',
];

const env = (name: string) => Deno.env.get(name) ?? '';

Deno.serve((req: Request) =>
  handlePhraseFindings(req, {
    geminiApiKey: env('GEMINI_API_KEY'),
    geminiModel: env('GEMINI_MODEL') || 'gemini-2.5-flash',
    supabaseUrl: env('SUPABASE_URL'),
    supabaseAnonKey: env('SUPABASE_ANON_KEY'),
    serviceRoleKey: env('SUPABASE_SERVICE_ROLE_KEY'),
    allowedOrigins: env('PHRASING_ALLOWED_ORIGINS')
      ? env('PHRASING_ALLOWED_ORIGINS')
          .split(',')
          .map((o) => o.trim())
      : DEFAULT_ORIGINS,
    dailyLimit: Number(env('PHRASING_DAILY_LIMIT')) || 30,
    fetch,
  }),
);
