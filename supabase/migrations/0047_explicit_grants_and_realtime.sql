-- ============================================================================
-- 0047 — explicit table privileges, and realtime for every synced table
--
-- ── Privileges ─────────────────────────────────────────────────────────────
-- Nothing in schema.sql or the migrations granted table access; the app relied
-- on Supabase's old default privileges, which gave anon and authenticated full
-- access to every new public table. Current Supabase images no longer do, so a
-- project set up today from this repository refused every query ("permission
-- denied for table tasks"). Row-level security still decides which rows; this
-- decides whether the table can be reached at all:
--
--   • authenticated — select/insert/update/delete on the tables the app uses
--   • anon          — nothing. Every read or write needs a signed-in user, so
--                     the public anon key reaches no table even if a policy
--                     were ever written wrongly.
--   • retired tables (Goals, Values, Wellness, Cycle, Journal) — kept with their
--     rows, readable by their owner, closed to writes.
--
-- ── Realtime ───────────────────────────────────────────────────────────────
-- 0028 published a fixed list of tables. daily_state_checkins (0037),
-- ritual_skips and day_context (0040) came later and were never added, so the
-- app's subscriptions to them received nothing. The retired core_values,
-- journal_entries and wellness_checkins were still published.
--
-- Safe to run more than once.
-- ============================================================================

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'tasks', 'habits', 'routines', 'morning_entries', 'reflections',
    'mood_check_ins', 'daily_state_checkins', 'ritual_skips', 'day_context'
  ] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;

  foreach t in array array[
    'core_values', 'goals', 'wellness_checkins', 'period_entries', 'journal_entries'
  ] loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- Tables created from here on should not inherit the old wide defaults either.
alter default privileges in schema public revoke all on tables from anon;

do $$
declare t text;
begin
  -- The publication exists once Realtime is enabled for the project (see 0028).
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  foreach t in array array['daily_state_checkins', 'ritual_skips', 'day_context'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
    -- A DELETE only carries the owner column with the full old row, which the
    -- realtime server needs to apply RLS and the client's user_id filter.
    execute format('alter table public.%I replica identity full', t);
  end loop;

  foreach t in array array['core_values', 'journal_entries', 'wellness_checkins'] loop
    if exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;
