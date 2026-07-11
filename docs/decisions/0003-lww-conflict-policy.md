# ADR 0003 — Last-write-wins conflict policy

**Status**: Accepted
**Date**: 2026-07

## Context

Two devices edit the same record while both are offline. When they
reconcile, one edit must be picked and one dropped. The choice defines
what "sync" actually means for the user.

## Options considered

1. **Last-write-wins by `updated_at`** — one field comparison, record-
   level replacement. Simple, unambiguous, no user-visible conflict
   dialog. Loses field-level edits from the "loser" side.
2. **Manual conflict resolution UI** — most correct, but the concept
   of "resolve a task-title conflict" doesn't fit a calm daily
   planner. It's an interruption pattern.
3. **CRDT (Yjs, Automerge)** — correct for concurrent editing; adds
   ~50KB of runtime, a shape constraint on every domain model, and
   significant test complexity. Overkill for a personal OS where the
   same human is on both devices.
4. **Field-level LWW** — richer than record-level LWW, but requires a
   per-field timestamp column and a merge routine per entity. High
   ongoing cost for a small edge-case gain.

## Decision

**Last-write-wins at the record level, by `updated_at`.**

- Every domain model has `updatedAt: ISOString`.
- On store `load()`, `mergeByUpdatedAt(local, remote)` picks per record.
- Local-only records (client id not in the remote set) are preserved,
  never dropped — the sync engine will land them on the next flush.

Implementation: `src/utils/lww.ts` (fully covered by tests).

## Consequences

- **Simple, testable, understandable.** The whole policy is 15 lines
  and 7 test cases.
- **A rare edit-both-devices race silently loses one side's changes.**
  We accept this: same human, same intent, extremely infrequent.
- **No user-facing conflict UI.** Preserves the calm surface.
- **`updatedAt` is load-bearing.** Every mutation must bump it. This is
  enforced by every store's `update()` helper.

## When to revisit

- If multi-user collaboration ships, LWW is inappropriate — replace
  with a CRDT (probably Yjs, given RN + web).
- If we ever see user reports of "my note got overwritten", this ADR
  gets a rethink.
