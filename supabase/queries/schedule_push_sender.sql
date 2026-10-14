-- ============================================================================
-- Schedule the push sender — production only, run once after migration 0058
-- and after `supabase functions deploy send-reminders --no-verify-jwt`.
--
--   supabase db query --linked -f supabase/queries/schedule_push_sender.sql
--
-- Every minute, pg_cron asks the send-reminders edge function to send whatever
-- has come due. The request carries the token 0058 made in Vault, read here at
-- call time, so it is never written down anywhere else.
--
-- Not a migration on purpose: scripts/db-test.sh replays every migration into
-- a throwaway database, and that database must not start calling production.
--
-- Safe to run again: scheduling a job by an existing name replaces it.
-- To stop sending:  select cron.unschedule('send-reminders');
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'send-reminders',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://htsbvzzplkbdrrimnkph.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-send-token', (select decrypted_secret from vault.decrypted_secrets
                       where name = 'send_reminders_token')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $job$
);
