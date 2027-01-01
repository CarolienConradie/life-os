// Supabase Edge Function: receives Apple Health data from the phone.
//
// The sender has a health key, not a JWT, so it is deployed without the JWT
// check and answers 401 to anything without a key. The handling lives in
// ../_shared/healthInHandler.ts, where the app's Jest suite tests it.
//
// Deploy (migration 0073 applied first):
//   supabase functions deploy health-in --no-verify-jwt

import { handleHealthIn } from '../_shared/healthInHandler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

Deno.serve((req: Request) =>
  handleHealthIn(req, {
    supabaseUrl: env('SUPABASE_URL'),
    serviceRoleKey: env('SUPABASE_SERVICE_ROLE_KEY'),
    fetch,
  }),
);
