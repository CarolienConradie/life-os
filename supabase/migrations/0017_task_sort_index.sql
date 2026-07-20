-- 0017_task_sort_index.sql
--
-- Manual drag-to-reorder for tasks.
--
-- `sort_index` is the user's hand-chosen position within a list. NULL means the
-- task has never been reordered, so it falls back to the app's natural
-- (due date → priority) sort behind any explicitly-ordered tasks. Keeping NULL
-- as "unordered" rather than defaulting to 0 means existing rows don't all
-- collapse to the same position on upgrade.
--
-- No backfill: every existing task stays NULL and keeps its current ordering
-- until the user drags something.

alter table public.tasks
  add column if not exists sort_index integer;

-- Ordering is always scoped to one user's list, and the app reads it alongside
-- the existing (user_id, due_date) access pattern.
create index if not exists tasks_user_sort_idx
  on public.tasks (user_id, sort_index);

comment on column public.tasks.sort_index is
  'Manual drag-order position within the user''s task list. NULL = never hand-ordered; falls back to due date/priority sort.';
