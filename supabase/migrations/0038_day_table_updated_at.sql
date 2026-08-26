-- ============================================================================
-- Migration 0038 — updated_at on the day-scoped tables
--
-- `wellness_checkins`, `morning_entries`, `reflections` and `mood_check_ins`
-- were created with `created_at` only and were never added to the
-- `touch_updated_at` trigger loop. Three consequences, all bad for a
-- longitudinal dataset:
--
--   • They cannot participate in `mergeByUpdatedAt` last-write-wins, so their
--     stores fall back to weaker policies — and `wellnessStore.load()` replaced
--     local with remote outright, letting a stale server copy silently beat a
--     fresh local edit.
--   • `created_at` is client-supplied and pinned to the *first* save of a day,
--     so there was no record anywhere of when a row was last written.
--   • A row edited on two devices had no field to arbitrate on.
--
-- Backfilled from `created_at`, which is the best available estimate for rows
-- written before this column existed. That is a lower bound, not a measurement:
-- a day that was re-saved several times will claim it was last written at its
-- first save. Nothing is fabricated beyond that, and every row written from
-- here on carries a real value.
--
-- Idempotent.
-- ============================================================================

alter table public.wellness_checkins add column if not exists updated_at timestamptz;
alter table public.morning_entries add column if not exists updated_at timestamptz;
alter table public.reflections add column if not exists updated_at timestamptz;
alter table public.mood_check_ins add column if not exists updated_at timestamptz;

-- Backfill, then make it required with a sensible default for new inserts.
update public.wellness_checkins set updated_at = created_at where updated_at is null;
update public.morning_entries set updated_at = created_at where updated_at is null;
update public.reflections set updated_at = created_at where updated_at is null;
update public.mood_check_ins set updated_at = created_at where updated_at is null;

alter table public.wellness_checkins alter column updated_at set default now();
alter table public.morning_entries alter column updated_at set default now();
alter table public.reflections alter column updated_at set default now();
alter table public.mood_check_ins alter column updated_at set default now();

alter table public.wellness_checkins alter column updated_at set not null;
alter table public.morning_entries alter column updated_at set not null;
alter table public.reflections alter column updated_at set not null;
alter table public.mood_check_ins alter column updated_at set not null;

-- Same trigger the entity tables already use, so an UPDATE (including the
-- UPDATE half of an upsert) stamps the row without the client being trusted.
do $$
declare t text;
begin
  foreach t in array array[
    'wellness_checkins','morning_entries','reflections','mood_check_ins'
  ] loop
    execute format(
      'drop trigger if exists set_updated_at on public.%I;
       create trigger set_updated_at before update on public.%I
       for each row execute function public.touch_updated_at();', t, t);
  end loop;
end $$;

comment on column public.morning_entries.updated_at is
  'Server-stamped on every write. Rows predating migration 0038 were backfilled from created_at, so their value is a lower bound rather than a measurement.';
