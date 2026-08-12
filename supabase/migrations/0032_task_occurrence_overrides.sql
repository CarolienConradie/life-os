-- 0032_task_occurrence_overrides.sql
--
-- overrides — per-occurrence edits for a recurring task, keyed by the
-- occurrence's scheduled date:
--   { "2026-08-19": { "dueTime": "11:30", "title": "Short session" } }
--
-- A recurring task is a single row, so editing it changed every future
-- occurrence. Rather than splitting the series into detached copies (which
-- would orphan completion_log and break streaks), an occurrence carries a thin
-- patch that the client merges on read. An absent key means the occurrence
-- matches the series.
--
-- Without this column the overrides live only in the local cache and are lost
-- on another device.
--
-- Idempotent: safe to run more than once.

alter table public.tasks
  add column if not exists overrides jsonb not null default '{}'::jsonb;

comment on column public.tasks.overrides is
  'Per-occurrence edits for a recurring task, keyed by occurrence date (YYYY-MM-DD).';
