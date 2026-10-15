-- ============================================================================
-- Migration 0063 — a routine's own reminder settings
--
-- ── routines.reminder ───────────────────────────────────────────────────────
-- { "enabled": bool, "leadMinutes": int, "followUpMinutes"?: int }
--
-- Whether this routine reminds at all, how long before its start (0 = at the
-- start), and an opt-in nudge that many minutes after the start if it hasn't
-- been started. Null: as before — on, at the start, no nudge — under the
-- account's routine-reminder setting, which still switches them all.
--
-- Additive. Idempotent. A routine that names no reminder is untouched, so a
-- client before this migration keeps syncing; one that sets a reminder needs it.
-- ============================================================================

alter table public.routines add column if not exists reminder jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'routines_reminder_object') then
    alter table public.routines
      add constraint routines_reminder_object
      check (reminder is null or jsonb_typeof(reminder) = 'object');
  end if;
end;
$$;

comment on column public.routines.reminder is
  'This routine''s reminder: {enabled, leadMinutes, followUpMinutes?}; null = on, at the start, no nudge (migration 0063).';

notify pgrst, 'reload schema';
