-- Migration 0012 — Routine day-of-week scheduling
--
-- Adds a `days` jsonb column to routines: an array of JS weekday numbers
-- (0 = Sun … 6 = Sat). An empty array means the routine applies every day.
-- Existing rows default to [] (unchanged behaviour).

alter table public.routines
  add column if not exists days jsonb not null default '[]'::jsonb;
