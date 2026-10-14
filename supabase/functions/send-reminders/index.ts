// Supabase Edge Function — sends the reminders that have come due, as Web Push.
//
// Called every minute by pg_cron (supabase/queries/schedule_push_sender.sql),
// with a token from Vault; it has no JWT, so it is deployed without the JWT
// check and answers 401 to anything without the token. The handling lives in
// ../_shared/sendRemindersHandler.ts, where the app's Jest suite tests it; the
// crypto in ../_shared/webPush.ts, held to RFC 8291's worked example.
//
// Deploy:
//   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=https://...
//   (migration 0058 applied)
//   supabase functions deploy send-reminders --no-verify-jwt
//   supabase db query --linked -f supabase/queries/schedule_push_sender.sql

import { handleSendReminders } from '../_shared/sendRemindersHandler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

Deno.serve((req: Request) =>
  handleSendReminders(req, {
    supabaseUrl: env('SUPABASE_URL'),
    serviceRoleKey: env('SUPABASE_SERVICE_ROLE_KEY'),
    vapid: {
      publicKey: env('VAPID_PUBLIC_KEY'),
      privateKey: env('VAPID_PRIVATE_KEY'),
      subject: env('VAPID_SUBJECT'),
    },
    fetch,
  }),
);
