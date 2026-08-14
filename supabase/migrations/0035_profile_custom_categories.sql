-- Migration 0035 — User-defined categories move to the profile
--
-- Custom task categories, habit categories and routine types used to live only
-- in device-local settings, while the tasks/habits/routines that reference them
-- synced through Postgres. The result on a second device was records pointing at
-- category ids that device had never heard of: routines vanished from their
-- (missing) group, and anything that resolved a label fell back to showing the
-- raw uuid.
--
-- Storing them on the profile keeps them with the account, so every device
-- resolves the same ids to the same label/icon/colour.
--
-- Shape: { "task": [{id,label,icon,color}], "habit": [...], "routine": [...] }
-- Existing rows default to {} and are backfilled from each client on next sign-in.

alter table public.profiles
  add column if not exists custom_categories jsonb not null default '{}'::jsonb;
