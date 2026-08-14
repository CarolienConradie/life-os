-- Migration 0036 — Drop the stale habit + routine taxonomy CHECK constraints
--
-- Same defect 0033 fixed for tasks. That migration's comment claims habits had
-- "no equivalent constraint" — they do, and so do routines. Both were written
-- once and never revisited, so the database still only accepts the vocabulary
-- that existed at the time:
--
--   habits_category_check  (0003) — health, focus, learning, movement, wellness
--                                   …the app has since added creativity + social
--   habits_cadence_check   (0001) — daily, weekly
--                                   …the app ships specificDays, interval,
--                                     monthly and nthWeekday too
--   routines_type_check    (0005) — morning, workday, evening, weekend
--
-- On top of those fixed sets, all three columns can now legitimately hold a
-- *user-defined* id (a generated uuid) from the custom categories / routine
-- types feature. The database can never know those ids.
--
-- Every insert or update using any unlisted value failed with
--   23514 violates check constraint "<name>"
-- and sat in the local sync queue forever. The effect was partial, which is why
-- it read as flaky rather than broken: habits in an old category synced while
-- ones in a newer or custom category silently never did, and a routine under a
-- custom type could not reach the server at all.
--
-- The columns stay `text not null` with their defaults. The valid *set* is owned
-- by the client, which is the only place that knows the user's custom entries.

alter table public.habits drop constraint if exists habits_category_check;
alter table public.habits drop constraint if exists habits_cadence_check;
alter table public.routines drop constraint if exists routines_type_check;
