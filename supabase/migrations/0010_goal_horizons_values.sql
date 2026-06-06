-- ============================================================================
-- Migration 0010 — Goal horizons + value laddering (Phase 2)
--
--   • goals.horizon — vision / year / quarter / month / week
--   • goals.value_id — ladders a goal up to a core value (FK → core_values,
--     set null if the value is deleted)
--
-- These power "alignment to values": the Life Alignment Score now weighs
-- progress on goals tied to the user's top values.
--
-- Safe to run repeatedly. Requires migration 0009 (core_values) first.
-- ============================================================================

alter table public.goals add column if not exists horizon text not null default 'quarter';
alter table public.goals add column if not exists value_id uuid;

-- FK to core_values (added separately so re-runs don't duplicate the constraint).
do $$
begin
  if not exists (
    select 1 from information_schema.table_constraints
    where constraint_name = 'goals_value_id_fkey' and table_name = 'goals'
  ) then
    alter table public.goals
      add constraint goals_value_id_fkey
      foreign key (value_id) references public.core_values (id) on delete set null;
  end if;
end $$;

alter table public.goals drop constraint if exists goals_horizon_check;
alter table public.goals add constraint goals_horizon_check
  check (horizon in ('vision','year','quarter','month','week'));
