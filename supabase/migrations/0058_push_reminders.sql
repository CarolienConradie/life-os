-- ============================================================================
-- Migration 0058 — reminders that reach the phone (Web Push)
--
-- A closed PWA cannot schedule a notification, so a server has to send it.
-- What fires when is still decided in one place, the app's reminderScheduler:
-- each device that computes the plan uploads the next week of it, as instants,
-- and the server only sends what has come due. It knows nothing of habits,
-- timezones or preferences, and so cannot disagree with the app about them.
--
-- ── profiles.reminder_prefs ─────────────────────────────────────────────────
-- Reminder preferences used to live on each device. The plan is uploaded by
-- whichever device last changed something, so every device has to plan from
-- the same preferences: they move to the account, newer winning at sign-in.
--
-- ── push_subscriptions ──────────────────────────────────────────────────────
-- One row per browser that said yes: its push-service endpoint and the two
-- keys the message is encrypted to. Owned by the user, never on realtime.
--
-- ── push_plan ───────────────────────────────────────────────────────────────
-- The reminders to send: an id (the app's own, e.g. habit-<id>-<date>), the
-- instant, the words, where a tap goes. `sent_at` once sent, so it never goes
-- twice.
--
-- ── The sender ──────────────────────────────────────────────────────────────
-- The `send-reminders` edge function, called every minute by pg_cron with a
-- token that is made here, kept in Vault and never leaves the database: the
-- function asks `check_send_reminders_token` rather than holding a copy. The
-- schedule itself is not in this file (supabase/queries/schedule_push_sender.sql)
-- so a throwaway test database that replays every migration does not start
-- calling production.
--
-- Additive. Idempotent.
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ── profiles.reminder_prefs ─────────────────────────────────────────────────
-- Which reminders, at what times — kept on the account so every device plans
-- the same ones; any of them may upload the plan. Newer wins at sign-in.
alter table public.profiles add column if not exists reminder_prefs jsonb;

-- ── push_subscriptions ──────────────────────────────────────────────────────

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  -- "iPhone · Safari" — so a list of devices can say which is which.
  device_label text,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "push_subscriptions_owner" on public.push_subscriptions;
create policy "push_subscriptions_owner" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;
revoke all on public.push_subscriptions from anon;

-- One browser, one owner: signing in as someone else on the same device hands
-- its endpoint over, rather than failing on a row the new user cannot see.
-- `security definer` only to delete the old owner's row for this endpoint; it
-- writes nothing but the caller's own.
create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_device_label text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device_label)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_device_label, 80))
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, device_label = excluded.device_label;
end;
$$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- ── push_plan ───────────────────────────────────────────────────────────────

create table if not exists public.push_plan (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  fire_at timestamptz not null,
  title text not null,
  body text not null default '',
  url text not null default '/',
  sent_at timestamptz,
  primary key (user_id, id)
);
create index if not exists push_plan_due_idx on public.push_plan (fire_at) where sent_at is null;

alter table public.push_plan enable row level security;
drop policy if exists "push_plan_owner" on public.push_plan;
create policy "push_plan_owner" on public.push_plan
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.push_plan to authenticated;
revoke all on public.push_plan from anon;

-- The whole plan, replaced in one transaction: everything not yet sent goes,
-- the new set comes in, and an id already sent is not sent again. `security
-- invoker`, so the owner policy decides; at most a week's worth is accepted.
create or replace function public.replace_push_plan(p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then
    raise exception 'a plan is an array of at most 300 reminders' using errcode = '22023';
  end if;
  delete from public.push_plan where user_id = auth.uid() and sent_at is null;
  insert into public.push_plan (user_id, id, fire_at, title, body, url)
  select auth.uid(), i ->> 'id', (i ->> 'fire_at')::timestamptz, left(i ->> 'title', 120),
         left(coalesce(i ->> 'body', ''), 240), coalesce(i ->> 'url', '/')
  from jsonb_array_elements(p_items) as i
  where (i ->> 'fire_at')::timestamptz > now()
    and (i ->> 'fire_at')::timestamptz < now() + interval '8 days'
  on conflict (user_id, id) do nothing;
end;
$$;
revoke execute on function public.replace_push_plan(jsonb) from public, anon;
grant execute on function public.replace_push_plan(jsonb) to authenticated;

-- ── The sender's side: server only ──────────────────────────────────────────

-- What has come due, claimed in one step so two overlapping runs cannot both
-- send it. Anything more than fifteen minutes late is dropped, not sent: a
-- sender that was down should not deliver this morning's nudges at noon. Rows
-- sent more than two days ago are cleared.
-- Dropped first so a replay of every migration in order still runs: 0060
-- changes what it returns, and a result type cannot be replaced in place.
drop function if exists public.claim_due_pushes(int);
create function public.claim_due_pushes(p_limit int default 500)
returns table (user_id uuid, id text, title text, body text, url text, fire_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_plan as p
  where (p.sent_at is null and p.fire_at < now() - interval '15 minutes')
     or p.sent_at < now() - interval '2 days';
  return query
  update public.push_plan as p
  set sent_at = now()
  from (
    select q.user_id, q.id from public.push_plan as q
    where q.sent_at is null and q.fire_at <= now()
    order by q.fire_at
    limit p_limit
    for update skip locked
  ) as due
  where p.user_id = due.user_id and p.id = due.id
  returning p.user_id, p.id, p.title, p.body, p.url, p.fire_at;
end;
$$;
revoke execute on function public.claim_due_pushes(int) from public, anon, authenticated;
grant execute on function public.claim_due_pushes(int) to service_role;

-- The cron job's token: made once, here, and kept in Vault.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'send_reminders_token') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'send_reminders_token',
      'Sent by pg_cron to the send-reminders edge function (migration 0058).'
    );
  end if;
end;
$$;

create or replace function public.check_send_reminders_token(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'send_reminders_token' and decrypted_secret = p_token
  );
$$;
revoke execute on function public.check_send_reminders_token(text) from public, anon, authenticated;
grant execute on function public.check_send_reminders_token(text) to service_role;

notify pgrst, 'reload schema';
