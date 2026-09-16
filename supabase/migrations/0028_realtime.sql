-- ============================================================================
-- Migration 0028 — Realtime convergence
--
-- Enables Postgres Changes streaming for the tables the client subscribes to,
-- so two devices that are open at the same time converge immediately instead
-- of waiting for the next pull (the foreground refresh or a manual tap).
--
--   • Adds each table to the `supabase_realtime` publication (idempotent).
--   • Sets `REPLICA IDENTITY FULL` so DELETE events carry `user_id` in their
--     `old` record. With the default replica identity only the primary key is
--     streamed, and the realtime server can't evaluate the owner RLS policy
--     (`auth.uid() = user_id`) — or the client's `user_id=eq.` filter — against
--     a row that doesn't include it. Deletes would silently never arrive.
--
-- Requires the Realtime service to be enabled in the Supabase dashboard (that
-- creates the `supabase_realtime` publication). Safe to run on a fresh
-- database; every statement is idempotent.
--
-- The list below is this migration's own history, not the current one. It says
-- the retired modules are omitted, but publishes three of their tables
-- (`core_values`, `journal_entries`, `wellness_checkins`) and misses the tables
-- added later. `0047_explicit_grants_and_realtime.sql` corrects both ends;
-- `supabase/tests/rls.test.sql` holds the publication to exactly the tables the
-- app subscribes to.
-- ============================================================================

do $$
declare t text;
begin
  foreach t in array array[
    'tasks',
    'habits',
    'routines',
    'core_values',
    'mood_check_ins',
    'journal_entries',
    'morning_entries',
    'reflections',
    'wellness_checkins'
  ] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;

    execute format('alter table public.%I replica identity full', t);
  end loop;
end $$;
