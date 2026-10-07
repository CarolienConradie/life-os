-- ============================================================================
-- Migration 0049 — app_days
--
-- What the app knows about a date *apart from its content*.
--
-- Every adherence number in the app has the same hole under it: a day with
-- nothing recorded is ambiguous between
--
--     "I did not do it"        — a behavioural observation
--     "I was not here at all"  — a measurement artefact
--
-- and nothing in the schema can tell them apart. `ritual_skips` (0040) closed
-- the gap for the two rituals, and only for days the person was in the app to
-- press Skip. This closes it for the day as a whole, from both ends:
--
--   • first_open_at / last_open_at — the app came to the foreground. Recorded
--     automatically, so it exists for days nothing else does.
--   • closed_at — the person said there was nothing more to log for that day.
--     A recorded decision, the same kind of fact as a ritual skip, offered the
--     morning after rather than prompted during the day.
--
-- Together they turn a silent day into one of three readings instead of one:
-- absent, present and silent, or present and accounted for.
--
-- ── Why timestamps and not a counter ────────────────────────────────────────
-- An `opens` count would be the one number in this app that is wrong by
-- design: two devices incrementing it, last write winning, loses whichever
-- count landed first. `least`/`greatest` on two timestamps commute, so the row
-- converges no matter which device writes when and in what order — and the
-- analytical question is whether the app was there that day, not how often.
--
-- That merge cannot be expressed in a PostgREST upsert, so the two writes are
-- functions and the rule lives here next to the table rather than in a client
-- that could drift from another client.
--
-- Fills forward only. Nothing can reconstruct whether the app was opened last
-- Tuesday, so every week without this table is a week that will never have the
-- column — the same argument 0043 and 0045 shipped on.
--
-- Idempotent.
-- ============================================================================

create table if not exists public.app_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The local calendar day this row describes.
  date date not null,
  -- Earliest and latest foreground on that day, across every device. Null
  -- means the app was never open on it — which is the observation.
  first_open_at timestamptz,
  last_open_at timestamptz,
  -- Set when the person recorded "nothing more to log for this day". A day can
  -- be closed without ever having been opened: closing is offered the next
  -- morning, for yesterday.
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);
create index if not exists app_days_user_idx on public.app_days (user_id);
create index if not exists app_days_user_date_idx on public.app_days (user_id, date desc);

drop trigger if exists set_updated_at on public.app_days;
create trigger set_updated_at before update on public.app_days
for each row execute function public.touch_updated_at();

alter table public.app_days enable row level security;
drop policy if exists "app_days_owner" on public.app_days;
create policy "app_days_owner" on public.app_days
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.app_days to authenticated;
revoke all on public.app_days from anon;

-- ── The two writes ──────────────────────────────────────────────────────────
-- `security invoker`, so the owner policy still decides: the function cannot
-- write a row for anyone but the caller, and `auth.uid()` is the only user id
-- it will ever insert.

create or replace function public.record_app_open(p_date date, p_at timestamptz)
returns void
language sql
security invoker
set search_path = public
as $$
  insert into public.app_days as d (user_id, date, first_open_at, last_open_at)
  values (auth.uid(), p_date, p_at, p_at)
  on conflict (user_id, date) do update
    set first_open_at = least(d.first_open_at, excluded.first_open_at),
        last_open_at = greatest(d.last_open_at, excluded.last_open_at);
$$;

-- The earliest closing stands, so replaying a queued close is a no-op rather
-- than a re-dating.
create or replace function public.close_app_day(p_date date, p_at timestamptz)
returns void
language sql
security invoker
set search_path = public
as $$
  insert into public.app_days as d (user_id, date, closed_at)
  values (auth.uid(), p_date, p_at)
  on conflict (user_id, date) do update
    set closed_at = coalesce(d.closed_at, excluded.closed_at);
$$;

-- Undo, for a mistap. Deliberately not a delete: the open times on the row are
-- an observation and are not the person's to retract.
create or replace function public.reopen_app_day(p_date date)
returns void
language sql
security invoker
set search_path = public
as $$
  update public.app_days
     set closed_at = null
   where user_id = auth.uid() and date = p_date;
$$;

revoke all on function public.record_app_open(date, timestamptz) from public, anon;
revoke all on function public.close_app_day(date, timestamptz) from public, anon;
revoke all on function public.reopen_app_day(date) from public, anon;
grant execute on function public.record_app_open(date, timestamptz) to authenticated;
grant execute on function public.close_app_day(date, timestamptz) to authenticated;
grant execute on function public.reopen_app_day(date) to authenticated;

-- Realtime, so a second device picks the day up the way it does every other
-- synced table (see 0047).
--
-- `replica identity full` is not optional: a DELETE otherwise carries only the
-- primary key, and the realtime server needs the whole old row to apply RLS and
-- the client's `user_id` filter to it. Set outside the publication check so the
-- table is correct even on a project where realtime is not enabled yet.
alter table public.app_days replica identity full;

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_days'
  ) then
    execute 'alter publication supabase_realtime add table public.app_days';
  end if;
end $$;
