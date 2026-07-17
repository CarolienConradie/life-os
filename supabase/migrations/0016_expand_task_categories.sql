-- ============================================================================
-- Migration 0016 — Expand task categories
--
-- The app supports 8 categories but the original DB constraint only allowed 5.
-- Running this after the earlier migration that added the constraint means
-- the check rule now matches what the app sends.
-- ============================================================================

alter table public.tasks drop constraint if exists tasks_category_check;
alter table public.tasks add constraint tasks_category_check
  check (category in ('work','health','personal','learning','social','finance','home','errands'));
