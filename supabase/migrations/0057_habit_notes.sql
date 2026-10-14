-- ============================================================================
-- Migration 0057 — a note on a day of a habit
--
-- ── habits.notes ────────────────────────────────────────────────────────────
-- { "2026-10-14": "Ten minutes, on the train" } — at most one note a day, keyed
-- by the local day it is about. Written from the day sheet; read on the habit's
-- detail screen, in History and in the person's own history CSV.
--
-- Free text, so it never leaves in the research export: that export carries no
-- free text at all (a habit there is an id and a category).
--
-- Additive. Idempotent.
-- ============================================================================

alter table public.habits
  add column if not exists notes jsonb not null default '{}'::jsonb;

comment on column public.habits.notes is
  'A note per day: {"YYYY-MM-DD": text}. Free text; never in the research export '
  '(migration 0057).';

notify pgrst, 'reload schema';
