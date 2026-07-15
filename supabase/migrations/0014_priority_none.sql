-- ============================================================================
-- Migration 0014 — Allow priority = 'none'
--
-- The app's type system and UI support a "None" priority level, but the
-- original inline check constraint only allowed 'low','medium','high'.
-- This migration drops the old unnamed constraint and recreates it as a
-- named constraint that also accepts 'none'.
-- ============================================================================

alter table if exists public.tasks
  drop constraint if exists tasks_priority_check;

alter table if exists public.tasks
  add constraint tasks_priority_check
  check (priority in ('none', 'low', 'medium', 'high'));
