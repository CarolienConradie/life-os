-- ============================================================================
-- Migration 0044 — the midday check-in becomes a real state slot
--
-- Migration 0042 made `midday` a ritual that can be prompted and declined, but
-- the prompt still opened the old mood check-in: a different questionnaire,
-- writing to a different table. Three prompts that all say "Check in" have to
-- record the same thing, so midday joins morning and evening here.
--
-- It asks the momentary block only — mood, energy, stress, anxiety — with the
-- same wording as the other two slots (see `constants/dailyState.ts`). The
-- off-slot columns stay null, exactly as they already do for morning, and no
-- constraint forces otherwise: the `slot` column plus the documented groups are
-- what the analytical layer pivots on.
--
-- The unique key (user_id, event_date, slot) already gives midday one check-in
-- per day for free.
--
-- Idempotent.
-- ============================================================================

alter table public.daily_state_checkins
  drop constraint if exists daily_state_checkins_slot_check;
alter table public.daily_state_checkins
  add constraint daily_state_checkins_slot_check
  check (slot in ('morning', 'midday', 'evening'));

comment on column public.daily_state_checkins.slot is
  'Which prompted moment this reading was taken in: morning, midday (the momentary block only), or evening.';
