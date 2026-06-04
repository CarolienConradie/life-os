-- ============================================================================
-- Migration 0003 — Habit tracking enhancements
--
-- Upgrades an existing `habits` table:
--   • adds `category` (Health / Focus / Learning / Movement / Wellness)
--   • adds reminder columns (`reminder_enabled`, `reminder_time`,
--     `reminder_weekday`)
--   • drops the now-unused `focus_area`
--
-- `completed_dates` is unchanged but is now interpreted as a multiset
-- (one entry per logged completion) to support targets > 1 per period.
-- Existing rows with unique dates remain valid (one completion per day).
--
-- Safe to run repeatedly.
-- ============================================================================

alter table public.habits add column if not exists category text not null default 'health';
alter table public.habits add column if not exists reminder_enabled boolean not null default false;
alter table public.habits add column if not exists reminder_time text;
alter table public.habits add column if not exists reminder_weekday int;

alter table public.habits drop column if exists focus_area;

alter table public.habits drop constraint if exists habits_category_check;
alter table public.habits add constraint habits_category_check
  check (category in ('health','focus','learning','movement','wellness'));
