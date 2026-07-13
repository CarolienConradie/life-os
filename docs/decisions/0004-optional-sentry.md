# ADR 0004 — Optional Sentry integration

**Status**: Accepted
**Date**: 2026-07

## Context

Production apps need crash reporting. Two constraints ruled out the
straightforward integration:

1. **Expo Go can't host `@sentry/react-native`.** The SDK needs native
   linking. Every contributor developing in Expo Go would have their
   dev experience broken by a hard import.
2. **We don't want to force a Sentry DSN** on solo developers running
   the app locally without an organisation account.

## Decision

`src/services/sentry.ts` is a **wrapper** that dynamically requires
`@sentry/react-native` only when `EXPO_PUBLIC_SENTRY_DSN` is set _and_
the package is installed. Every public method (`initSentry`,
`captureException`, `captureMessage`, `setUser`) short-circuits to a
no-op otherwise.

The wrapper is called from:

- `App.tsx` — `initSentry()` on boot.
- `ErrorBoundary` — `captureException` in `componentDidCatch`.
- `authStore` — `setUser` on sign-in, `setUser(null)` on sign-out.
- `syncEngine` — `captureException` on the _first_ failure of each op
  (persistent failures don't spam the project).

## Consequences

- **Expo Go still works.** Zero-DSN dev is unaffected.
- **Sentry activation is a 3-step process, not a code change.**
  Install package, add the config plugin, set the DSN. Documented in
  the wrapper's header.
- **TypeScript can't type-check against Sentry's real types** because
  they're behind a dynamic require. The wrapper types the module as
  `any` locally — small blast radius, worth the portability.
- **We forgo Sentry's Expo integration `sentry-expo`.** It was
  deprecated in favour of the RN SDK; using it would be tech debt on
  arrival.

## When to revisit

- Once the app has a dev build pipeline (EAS) and every contributor
  targets it, we could hard-import the SDK and delete the dynamic
  require. That's a nice-to-have, not urgent.
- If we adopt a Sentry alternative (Bugsnag, Logsnag), the wrapper's
  shape (`captureException(err, ctx)`, `setUser(user)`) is portable
  enough to swap the implementation without touching call sites.
