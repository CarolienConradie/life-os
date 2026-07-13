# Architecture Decision Records

Load-bearing choices with the "why" behind them, kept short and dated.
When a decision is superseded, the old ADR stays (marked `Superseded by
NNNN`) so future readers can trace the reasoning.

| #    | Title                                                               | Status   |
| ---- | ------------------------------------------------------------------- | -------- |
| 0001 | [Zustand over Redux / TanStack Query](./0001-zustand-over-redux.md) | Accepted |
| 0002 | [Local-first data](./0002-local-first.md)                           | Accepted |
| 0003 | [Last-write-wins conflict policy](./0003-lww-conflict-policy.md)    | Accepted |
| 0004 | [Optional Sentry integration](./0004-optional-sentry.md)            | Accepted |

## Writing a new ADR

Copy the shape from any existing one — a working ADR fits on one screen:

```
# ADR NNNN — <title>

**Status**: Proposed | Accepted | Superseded by NNNN
**Date**: YYYY-MM

## Context
What forces are pushing on this decision.

## Decision
The choice made, in one paragraph.

## Consequences
Both the good and the bad. What we accept in exchange.

## When to revisit
The signals that would open this ADR back up.
```
