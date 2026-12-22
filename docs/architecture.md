# Architecture

## Layers

```
┌──────────────────────────────────────────────────────────────┐
│                          screens/                            │  presentation
│    (DashboardScreen, TasksScreen, HabitsScreen, …)           │
└─────────────────────────┬────────────────────────────────────┘
                          │ hooks, features
┌─────────────────────────▼────────────────────────────────────┐
│                       features/                              │  composition
│    (TaskRow, HabitCard, IntentionPill, UpNextSection, …)     │
└─────────────────────────┬────────────────────────────────────┘
                          │
┌─────────────────────────▼────────────────────────────────────┐
│                      components/                             │  primitives
│    (Text, Card, Button, ProgressRing, ErrorBoundary, …)      │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│                         hooks/                               │  glue
│    (useTheme, useBootstrap, useDailyOverview, …)             │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│                         store/                               │  state
│    (Zustand stores — one per domain slice)                   │
└─────────────────────────┬────────────────────────────────────┘
                          │
┌─────────────────────────▼────────────────────────────────────┐
│                       services/                              │  I/O
│    (Supabase client, entity services, syncEngine, storage,   │
│     notifications, sentry)                                   │
└─────────────────────────┬────────────────────────────────────┘
                          │
                     ┌────┴─────┐
                     ▼          ▼
                 Supabase   AsyncStorage
```

Data flows down, events flow up. Screens read from stores via hooks; stores
mutate through services; services own the network + storage boundary. No screen
imports a service directly.

Services mostly do not import stores either, and the ones that do are the
orchestrators rather than the I/O: `dataLoad` and `realtimeSync` exist to drive
every store at once, and `syncEngine` sends every write, the first time and any
time after, through the stores' own record sync (`store/recordSync.ts`). The rule that still holds, and the one worth holding, is the other
direction: an entity service (`tasksService`, `habitsService`, …) knows about
Supabase and nothing about state.

## Auth-driven navigation

`RootNavigator` renders one of four zones purely from `authStore.status`:

| status                                  | zone               |
| --------------------------------------- | ------------------ |
| `initializing`                          | `SplashScreen`     |
| `unauthenticated`                       | `AuthNavigator`    |
| `authenticated` + `!onboardingComplete` | `OnboardingScreen` |
| `authenticated` + `onboardingComplete`  | `AppNavigator`     |

Sign-in, sign-out, and token expiry all re-route automatically — no
imperative navigation calls anywhere.

## Offline-first data flow

Every store follows the same recipe. It is written once: `store/recordSync.ts`
for entities keyed by id, `store/dayEntrySync.ts` for those keyed by day.

```
User taps a button
  │
  ▼
store.mutation()
  │
  ├─ 1. Update local state           (instant paint)
  ├─ 2. Persist to AsyncStorage      (survives cold start)
  ├─ 3. Enqueue a SyncOp in syncQueue (survives being closed mid-save)
  ├─ 4. syncEngine sends it          (removed once the server has it)
  │
  └─ On network / auth failure:
       │
       └─ It stays queued, and syncEngine flushes on a 10s
          tick with exponential backoff (5s → 30m cap)
```

Reconciliation on `load()` uses last-write-wins by `updated_at` timestamp
(`mergeByUpdatedAt`) so a fresh local edit isn't clobbered by a stale server
copy. Details: [docs/sync.md](./sync.md).

## What each folder owns

| Folder        | Owns                                                               |
| ------------- | ------------------------------------------------------------------ |
| `screens/`    | Route-level compositions; navigation params; screen-local UI state |
| `features/`   | Domain-specific composites (task rows, habit cards, ritual cards)  |
| `components/` | Design-system primitives; nothing here knows about tasks / habits  |
| `navigation/` | Route tables, navigators, sidebar chrome                           |
| `store/`      | Zustand stores, one per domain; selectors sit next to their store  |
| `services/`   | Network I/O, storage, notifications, sync engine, crash reporting  |
| `hooks/`      | Cross-cutting hooks that don't warrant their own store             |
| `utils/`      | Pure functions — dates, IDs, streak math, LWW merge                |
| `constants/`  | Design tokens, options tables, static config                       |
| `types/`      | Domain models + DB row shapes                                      |

## Key design decisions

Load-bearing choices with the "why" behind them live in
[docs/decisions/](./decisions/). Highlights:

- **Zustand over Redux / TanStack Query** — small stores, no boilerplate, no
  hard dependency on a network layer. Fine for a single-user personal OS.
- **Local-first over online-first** — the ritual must work in a subway.
- **Last-write-wins conflict policy** — same human on both devices means LWW
  is a fair trade for zero coordination overhead; a CRDT would be overkill.
- **Sentry is optional** — Expo Go can't host native crash-reporting, so the
  wrapper silently no-ops when `EXPO_PUBLIC_SENTRY_DSN` is absent.

## Testing

- Unit tests cover pure utils, selectors, and store mutations.
- `syncEngine` tests mock every entity service. `recordSync` tests stand in for
  the Supabase client instead, so the services and their errors are the real ones.
- Three Maestro golden flows in [`.maestro/`](../.maestro/) — demo mode, add a
  task, record a check-in. They run on an Android emulator weekly rather than
  per push ([`e2e.yml`](../.github/workflows/e2e.yml)); a Gradle build per commit
  is not worth the free runner minutes for three smoke tests.

Run with `npm test`. Coverage focus in `jest.config.js` is on `utils/`,
`store/`, and `services/sync*`.
