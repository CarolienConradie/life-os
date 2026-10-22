// Supabase Edge Function — the day pack: the next week of what's due, as one
// JSON document, for a device that works offline from it (the e-ink planner).
// The format, and a script that reads it, are in docs/day-pack.md.
//
//   GET /functions/v1/day-pack?tz=Africa/Johannesburg
//   Authorization: Bearer <the user's access token>
//
// Read-only, and read as the caller: their token goes to the database, so
// row-level security returns their rows and nobody else's. What is due is not
// worked out here but by the app's own code, which this function imports from
// src/ — see deno.json beside this file for how those imports resolve, and
// src/services/dayPackHandler.test.ts for the check that keeps them loadable.
// The handling lives in ../_shared/dayPackHandler.ts, where Jest tests it.
//
// Deploy (no secrets; no migration):
//   supabase functions deploy day-pack

import { handleDayPack } from '../_shared/dayPackHandler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

Deno.serve((req: Request) =>
  handleDayPack(req, {
    supabaseUrl: env('SUPABASE_URL'),
    supabaseAnonKey: env('SUPABASE_ANON_KEY'),
    fetch,
  }),
);
