-- ============================================================================
-- Migration 0072 — updated_at keeps the time an edit was made
--
-- `touch_updated_at` set `updated_at` to the server's clock on every update,
-- replacing the edit time the app sends. Tasks, habits and routines are
-- written conditionally (`updateIfNotStale`: apply only if the row is not
-- newer than this edit), so that check compared this edit's time with when
-- the other edit *arrived*, not when it was made. The case it got wrong:
--
--   • the laptop edits a task on Thursday, offline;
--   • the phone edits it on Friday morning, offline;
--   • the laptop syncs at noon, and the row says Friday noon;
--   • the phone syncs, and its later edit is refused as older.
--
-- Now an update that moves `updated_at` forward keeps the time it carries.
-- Anything else still gets the clock: a write that sets no time (a function,
-- a fix by hand), and one that would move the row back, so an older edit
-- written without the condition can't make a newer row look old to the other
-- devices. That is what inserts did already: their `default now()` only
-- applies when the app sends no time.
--
-- One function, so every table with the trigger changes at once. Tested in
-- supabase/tests/updated_at.test.sql.
--
-- Replaces a function only. Idempotent.
-- ============================================================================

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  if new.updated_at is null or new.updated_at <= old.updated_at then
    new.updated_at = now();
  end if;
  return new;
end; $$;
