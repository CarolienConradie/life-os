# ADR 0001 — Zustand over Redux / TanStack Query

**Status**: Accepted
**Date**: 2026-07

## Context

LifeOS holds ~15 domain slices (tasks, habits, routines, goals, values,
cycle, morning, reflection, wellness, mood, medication, shopping,
settings, auth, undo). Each has straightforward mutations and selectors.
There is one user per install, no realtime collaboration, and no server
state that lives outside the user's own account.

## Options considered

1. **Redux Toolkit** — battle-tested, opinionated, but every store here
   would be a slice + reducers + selectors + async thunks — significant
   boilerplate for a single-user app, and the DevTools value is muted by
   the local-first pattern (mutations aren't waiting on the network).
2. **TanStack Query** — great for server state, would collapse the
   load-and-cache boilerplate. But it doesn't own optimistic UI state
   the way our stores need to (undo, cross-store selectors, offline
   mutations that survive a cold start), and layering it _on top of_
   Zustand for the offline queue would duplicate cache responsibilities.
3. **Zustand** — hooks-first, no boilerplate, tiny footprint, no
   context provider needed, selectors are plain functions. Works
   comfortably alongside our own storage/sync layer.

## Decision

Use **Zustand** for every store. Selectors sit in the same file as the
store, kept as pure functions memoized via `memoSelector` for stable
references. Server-state responsibilities (fetch, cache, retry, sync)
are moved down into `services/syncEngine.ts` — the store layer is only
responsible for what the UI reads.

## Consequences

- **Store boilerplate is minimal.** New domains cost ~150 LOC apiece.
- **Testing is easy** — stores are plain functions; tests use
  `useStore.setState(...)` to seed state and drive mutations.
- **We own the sync layer.** No off-the-shelf retry / cache. That was a
  net win: our sync layer is 300 LOC total (`syncQueue` + `syncEngine` +
  `lww`) and behaves exactly the way our offline-first UX needs.
- **Cross-store composition is manual** (e.g. `useDailyOverview` combines
  five stores). That's more work than a global selector graph, but it
  makes dependencies explicit and testable.

## When to revisit

- If a second engineer joins full-time and the "one file per store"
  discipline starts to slip, TanStack Query would give a clearer
  separation between server and client state.
- If multi-user collaboration lands, the sync layer needs to become a
  CRDT — at which point a purpose-built library (Yjs, Automerge) is a
  better substrate than Zustand + custom code.
