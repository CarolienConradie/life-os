# ADR 0002 — Local-first data

**Status**: Accepted
**Date**: 2026-07

## Context

LifeOS is a daily-use personal planner. Two situations must feel
seamless: cold-starting on the phone at breakfast, and logging a habit
while offline on a walk. A conventional "fetch on mount, block on
network" pattern makes both of those feel broken.

## Decision

Every store is **local-first**:

1. On mount, paint from an AsyncStorage cache immediately (never a
   loading spinner blocking the UI).
2. In the background, reconcile with Supabase using LWW-by-`updated_at`.
3. Every mutation applies locally + persists to the cache instantly.
4. Every mutation is queued, then sent in the background, and stays
   queued until the server has it (`services/syncQueue.ts`,
   `services/syncEngine.ts`).

Details of the sync protocol live in [docs/sync.md](../sync.md).

## Consequences

- **The UI never waits on the network.** Dashboards paint from cache
  in <100ms even on cold start.
- **The app runs fully without Supabase.** Absent credentials leave
  `isSupabaseConfigured = false`; the "backend" is just AsyncStorage.
  That's the demo mode, and it's a real product surface, not a hack.
- **Reconciliation is coarse.** LWW at the record level occasionally
  overwrites concurrent field-level edits from a second device. See
  [ADR 0003](./0003-lww-conflict-policy.md) for why we accept that.
- **We own the retry story.** Silent `catch {}` is banned; every write
  goes through the queue and leaves it only once it has landed. Details in
  [docs/sync.md](../sync.md).

## Rejected alternatives

- **Online-first with a spinner** — kills the "calm daily use" story.
- **Local-only** — no cross-device sync makes the product feel like
  a scratchpad, not a life OS.
- **Realtime subscriptions** — Supabase Realtime is on the roadmap but
  wasn't wired first because it doesn't fix the offline case; local-
  first is a prerequisite either way.

## When to revisit

- If multi-user collaboration lands, CRDT / OT replaces LWW and this
  ADR is superseded.
- If cache size becomes a concern (unlikely at personal-planner scale),
  a rolling window instead of full-history mirror.
