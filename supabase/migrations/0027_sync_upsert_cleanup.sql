-- ============================================================================
-- Migration 0027 — Sync upsert cleanup
--
--   • Removes duplicate (user_id, date) rows from the three "one-per-day"
--     tables (wellness_checkins, morning_entries, reflections) so the client's
--     `upsert(...).single()` no longer trips PostgREST's
--     "Cannot coerce the result to a single JSON object" error.
--   • Adds a unique index on (user_id, date) if missing. morning_entries gets
--     the constraint from 0006, but reflections and wellness_checkins relied on
--     schema.sql alone — `create table if not exists` never adds it to an
--     existing table, so older databases were syncing into unconstrained tables.
--
-- Safe to run on a fresh database too (the deletes are no-ops without dupes).
-- ============================================================================

-- ── Deduplicate: keep the newest row per (user_id, date) ─────────────────────
delete from public.wellness_checkins w
using public.wellness_checkins w2
where w.user_id = w2.user_id
  and w.date = w2.date
  and (w.created_at, w.id) < (w2.created_at, w2.id);

delete from public.morning_entries m
using public.morning_entries m2
where m.user_id = m2.user_id
  and m.date = m2.date
  and (m.created_at, m.id) < (m2.created_at, m2.id);

delete from public.reflections r
using public.reflections r2
where r.user_id = r2.user_id
  and r.date = r2.date
  and (r.created_at, r.id) < (r2.created_at, r2.id);

-- ── Enforce uniqueness so an upsert can only ever match one row ─────────────
create unique index if not exists wellness_checkins_user_date_key
  on public.wellness_checkins (user_id, date);

create unique index if not exists morning_entries_user_date_key
  on public.morning_entries (user_id, date);

create unique index if not exists reflections_user_date_key
  on public.reflections (user_id, date);
