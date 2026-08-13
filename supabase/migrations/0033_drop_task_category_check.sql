-- 0033_drop_task_category_check.sql
--
-- Drop the fixed-list CHECK on tasks.category.
--
-- The constraint allowed only the eight built-in categories:
--   work, health, personal, learning, social, finance, home, errands
--
-- But custom task categories are a product feature — Settings and the task
-- composer both let you add your own ("Hobbies"), stored as
-- `customTaskCategories`. The database could never know those ids, so every
-- insert or update of a task using one failed with
--   23514 violates check constraint "tasks_category_check"
-- and the write sat in the local sync queue forever. The effect was that a
-- single custom category silently stopped ALL task sync between devices, while
-- habits and routines kept working — `habits` has no equivalent constraint
-- (only `cadence`), which is why custom habit categories were unaffected.
--
-- The column stays `text not null`; the *set* of valid categories is owned by
-- the client, which is the only place that knows the user's custom ones.
--
-- Idempotent: safe to run more than once.

alter table public.tasks
  drop constraint if exists tasks_category_check;

comment on column public.tasks.category is
  'Task category id — a built-in or a user-defined custom category. Deliberately unconstrained: custom ids are user data and unknown to the schema.';
