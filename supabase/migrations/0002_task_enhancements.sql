-- ============================================================================
-- Migration 0002 — Task management enhancements
--
-- Brings an existing `tasks` table (from the initial schema.sql) up to date:
--   • renames `notes` → `description`
--   • adds `category` (Work / Health / Personal / Learning / Social)
--   • adds `recurrence` (none / daily / weekdays / weekly / monthly)
--   • drops the now-unused `focus_area`
--   • adds a (user_id, due_date) index for the date-range views
--
-- Safe to run on a fresh database too — every step is guarded.
-- ============================================================================

-- New columns (additive, idempotent)
alter table public.tasks add column if not exists description text;
alter table public.tasks add column if not exists category text not null default 'personal';
alter table public.tasks add column if not exists recurrence text not null default 'none';

-- Carry old notes content over to description, then retire legacy columns.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'notes'
  ) then
    update public.tasks set description = notes where description is null;
  end if;
end $$;

alter table public.tasks drop column if exists notes;
alter table public.tasks drop column if exists focus_area;

-- (Re)assert check constraints.
alter table public.tasks drop constraint if exists tasks_category_check;
alter table public.tasks add constraint tasks_category_check
  check (category in ('work','health','personal','learning','social'));

alter table public.tasks drop constraint if exists tasks_recurrence_check;
alter table public.tasks add constraint tasks_recurrence_check
  check (recurrence in ('none','daily','weekdays','weekly','monthly'));

-- Index for Today / Upcoming / Weekly queries.
create index if not exists tasks_user_due_idx on public.tasks (user_id, due_date);
