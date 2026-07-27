-- 0025_task_tags.sql
--
-- tags — a free-form, multi-value label on a task, distinct from its single
-- `category`. Categories answer "what area of life" (one per task, with a fixed
-- palette); tags answer "how do I want to slice this" (many per task, ad-hoc:
-- #errands, #q3, #waiting-on-sam). This is the organisational primitive the app
-- was missing — `category` had been doing the job of list, project AND tag.
--
-- Stored as a text[] (like recurrence_days), defaulting to an empty array so
-- existing rows read back as "no tags". Idempotent: safe to run more than once.

alter table public.tasks
  add column if not exists tags text[] not null default '{}'::text[];

comment on column public.tasks.tags is
  'Free-form labels for cross-cutting organisation, separate from the single category. e.g. {errands, q3}.';
