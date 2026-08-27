-- ============================================================================
-- Migration 0042 — a third ritual slot: the midday check-in
--
-- The morning and evening rituals bookend the day and are prompted. The mood
-- check-in sits between them and was never prompted at all, so the middle of
-- the day — the part neither ritual can see — was only ever recorded when the
-- user happened to remember.
--
-- Prompting it means it can also be *declined*, and a declined check-in has to
-- be distinguishable from one that never happened for the same reason it does
-- for the other two: the days a check-in gets skipped are not a random sample
-- of days. So `ritual_skips` gains a third legal value.
--
-- Idempotent.
-- ============================================================================

alter table public.ritual_skips drop constraint if exists ritual_skips_ritual_check;
alter table public.ritual_skips
  add constraint ritual_skips_ritual_check check (ritual in ('morning', 'midday', 'evening'));

comment on column public.ritual_skips.ritual is
  'Which prompted ritual was declined: morning, midday (the mood check-in), or evening.';
