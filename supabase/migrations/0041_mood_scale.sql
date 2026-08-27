-- ============================================================================
-- Migration 0041 — put the mood check-in on the same 1–10 scale as the rituals
--
-- `mood` was measured two different ways: 1–10 in the morning and evening state
-- check-ins, 1–5 (emoji faces) in the quick mood check-in. That made the one
-- question asked at every point of the day the one question that could not be
-- compared across the day — the whole point of asking it three times.
--
-- ── Why a `mood_scale` column rather than just widening the check ───────────
--
-- Widening `mood` to 1–10 on its own would make every existing row ambiguous.
-- A stored `4` written in July means "good" on a five-point scale; read on a
-- ten-point scale it means "below middle". The number is identical and the
-- meaning inverts, with nothing in the row to say which was intended.
--
-- So each row now records the scale it was answered on. Existing rows are
-- stamped 5, new rows default to 10, and every consumer resolves a value
-- against its own scale. Nothing historical is rewritten or reinterpreted:
-- a 1–5 answer stays a 1–5 answer forever, and analysis can either keep the
-- series separate or convert it deliberately, knowing it is doing so.
--
-- Idempotent.
-- ============================================================================

-- Add stamped as 5 so every *existing* row is correctly labelled...
alter table public.mood_check_ins
  add column if not exists mood_scale smallint not null default 5;

-- ...then flip the default so every *new* row is on the ten-point scale.
alter table public.mood_check_ins alter column mood_scale set default 10;

alter table public.mood_check_ins drop constraint if exists mood_check_ins_mood_scale_check;
alter table public.mood_check_ins
  add constraint mood_check_ins_mood_scale_check check (mood_scale in (5, 10));

-- The old bound was `between 1 and 5`. Replace it with one that admits both
-- scales and ties the value to the scale it was answered on, so a 1–5 row can
-- never hold a 7 and a 1–10 row can never silently masquerade as a 1–5 one.
alter table public.mood_check_ins drop constraint if exists mood_check_ins_mood_check;
alter table public.mood_check_ins
  add constraint mood_check_ins_mood_check check (mood >= 1 and mood <= mood_scale);

-- ── energy and stress were never actually asked ─────────────────────────────
-- `QuickMoodScreen` saved `energy: 5, stress: 5` as literal constants on every
-- check-in, and the columns are NOT NULL DEFAULT 5, so every stored value is a
-- fabricated mid-scale number indistinguishable from a reported one. Plotting
-- them against the real morning/evening values would draw a flat midday line
-- and read as a finding.
--
-- The columns become nullable so a check-in that does not ask can say so.
-- Existing values are left untouched rather than nulled: `mood_scale = 5`
-- already identifies every pre-migration row, so consumers can tell which
-- energy/stress values were never answered without this migration rewriting
-- history to make the point.
alter table public.mood_check_ins alter column energy drop not null;
alter table public.mood_check_ins alter column stress drop not null;
alter table public.mood_check_ins alter column energy drop default;
alter table public.mood_check_ins alter column stress drop default;

comment on column public.mood_check_ins.energy is
  'Nullable since 0041. Rows with mood_scale = 5 predate the question being asked and hold a hardcoded 5 — do not analyse those.';

comment on column public.mood_check_ins.mood_scale is
  'The scale `mood` was answered on: 5 for rows predating migration 0041 (emoji faces), 10 thereafter, matching daily_state_checkins. Never reinterpret a value without reading this.';
