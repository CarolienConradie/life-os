-- ============================================================================
-- Migration 0005 — Routine scheduling system
--
-- Reworks routine categorisation from a free "time_of_day" into the four
-- structured types: morning / workday / evening / weekend.
--   • renames time_of_day → type
--   • maps legacy values (midday/afternoon → workday, night → evening)
--   • adds a check constraint
--
-- Step time blocks live inside the existing `steps` jsonb (a `timeBlock` field
-- per step), so no column change is needed there.
--
-- Safe to run on a fresh database too.
-- ============================================================================

-- Rename the column if the old one still exists.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'routines' and column_name = 'time_of_day'
  ) then
    alter table public.routines rename column time_of_day to type;
  end if;
end $$;

-- Ensure the column exists (fresh-install safety).
alter table public.routines add column if not exists type text not null default 'morning';

-- Map any legacy time-of-day values onto the four routine types.
update public.routines set type = 'workday'  where type in ('midday', 'afternoon');
update public.routines set type = 'evening'  where type = 'night';
update public.routines set type = 'morning'  where type not in ('morning','workday','evening','weekend');

alter table public.routines drop constraint if exists routines_type_check;
alter table public.routines add constraint routines_type_check
  check (type in ('morning','workday','evening','weekend'));
