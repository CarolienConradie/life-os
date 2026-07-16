-- ============================================================================
-- Migration 0015 — Task completion log
--
-- Adds a JSONB `completion_log` column to the tasks table so that recurring
-- tasks can track per-occurrence outcomes (completed / skipped / missed).
-- This powers:
--   • expanded upcoming view showing all future occurrences
--   • per-occurrence skip / complete interaction
--   • task completion history / calendar view
-- ============================================================================

alter table public.tasks add column if not exists completion_log jsonb not null default '[]';
