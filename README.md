# LifeOS

Local-first planner for tasks, habits, routines, check-ins and reflections — with analytics that won't claim more than the data supports.

[![CI](https://github.com/CarolienConradie/life-os/actions/workflows/ci.yml/badge.svg)](https://github.com/CarolienConradie/life-os/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-All_rights_reserved-orange.svg)](LICENSE)

Built with **Expo + React Native + TypeScript**, **React Navigation**,
**Zustand**, **Supabase**, **React Hook Form** and **Zod**, with a
local-first offline-capable sync layer throughout.

> **Status: work in progress — and a personal passion project.** This is a solo
> side project I build and use in my own time, outside of client work. I use it
> every day, so it is genuinely alive rather than a demo, but it is not a
> finished commercial product: there is no public release, no store listing, and
> the roadmap is whatever I decide at the weekend. Expect rough edges and
> breaking changes.
>
> It is one of several projects I work on. The rest stay private while they are
> in flight — I am happy to walk through any of them, or share read-only access,
> on request.

---

## Documentation

- [Architecture](./docs/architecture.md) — layers, data flow, folder
  responsibilities.
- [Sync](./docs/sync.md) — the offline-first contract; how the queue,
  the engine, and LWW reconciliation fit together.
- [Architecture Decision Records](./docs/decisions/) — Zustand,
  local-first, LWW, optional Sentry.
- [Contributing](./CONTRIBUTING.md) — setup, workflow, conventions.
- [`showcase/`](./showcase/) — a static "how it works" page and component
  gallery, served on its own (`node showcase/serve.mjs`, port 8799). No
  build step and no dependency on the app; it describes the shipped
  feature set, so it needs editing when that changes.

Built on **Expo SDK 54** (React 19, React Native 0.81) — compatible
with the current Expo Go from the App Store / Play Store.

The SDK is pinned there on purpose. Expo Go ships one SDK version, and a newer
SDK can only be run on a device through a custom development build, which needs
a paid Apple Developer account to install on an iPhone. Staying on 54 is what
keeps "scan the QR code and it runs on your phone" true and free. The cost is
visible in `npm audit`: most of what it reports sits in the Expo CLI and Metro,
is fixed only by SDK 57, and none of it ships in the app bundle — it is build
tooling. Everything fixable without that jump is fixed in the lockfile.

## Requirements

- **Node 22** (pinned in `.nvmrc` and in `engines`, which is also what Vercel
  reads). Older Node will not run Expo SDK 54 tooling.
- iOS Simulator / Android Emulator, or the **Expo Go** app on a
  physical device.

```bash
nvm use          # v22.x
```

## Getting started

```bash
cd life-os
npm install
cp .env.example .env      # then add your Supabase credentials (optional)
npm start                 # press i (iOS), a (Android), or scan the QR in Expo Go
```

The app runs **without a backend** in a local-first "demo" mode —
every store caches to the device, so you can explore the full
interface immediately. Connect Supabase to enable real accounts and
cross-device sync.

### Scripts

| Script                 | What it does                      |
| ---------------------- | --------------------------------- |
| `npm start`            | Start the Expo dev server         |
| `npm run ios`          | Open in the iOS Simulator         |
| `npm run android`      | Open in the Android Emulator      |
| `npm run typecheck`    | `tsc --noEmit` across the project |
| `npm run lint`         | ESLint                            |
| `npm run lint:fix`     | ESLint with autofix               |
| `npm run format`       | Prettier                          |
| `npm run format:check` | Prettier check (used in CI)       |
| `npm test`             | Jest                              |
| `npm run test:watch`   | Jest in watch mode                |
| `npm run test:ci`      | Jest with coverage (used in CI)   |
| `npm run test:db`      | pgTAP access-control suite        |
| `npm run knip`         | Unused files, exports, deps       |
| `npm run verify`       | Every check CI runs, in its order |

## CI

Every push and PR runs typecheck, lint, format:check, tests with coverage,
unused-code detection and a web export build via
[GitHub Actions](./.github/workflows/ci.yml); the `data-science/` pytest and
ruff run when that folder changes, and the pgTAP suite when `supabase/` does
([db.yml](./.github/workflows/db.yml)). A change to only docs, the showcase or
the Maestro flows skips it.

`npm install` installs a pre-push hook that runs `npm run verify` first, so a
red build is caught before the push.

## Testing

Unit tests cover the pure utilities, selectors, store mutations, and
the sync layer:

- `src/utils/lww.test.ts` — LWW merge policy.
- `src/services/syncQueue.test.ts` — durable outbox with dedupe rules.
- `src/services/syncEngine.test.ts` — flush behaviour, backoff,
  handler dispatch.
- `src/store/tasksStore.test.ts`, `habitsStore.test.ts`,
  `routinesStore.test.ts` — every mutation path + selectors.

Coverage is measured over all of `src`, and the floors in `jest.config.js` are
per folder — one blended number lets a well-covered utility absorb a whole
untested service, which is how the gap below opened in the first place.

| Folder                                    | Statements | Floor |
| ----------------------------------------- | ---------: | ----: |
| `utils/`                                  |      80.8% |    78 |
| `store/`                                  |      68.2% |    65 |
| `constants/`                              |      58.1% |    55 |
| `services/`                               |      49.7% |    47 |
| screens, components, features, hooks, nav |       7.4% |     7 |
| **all of `src`**                          |  **39.1%** |     — |

The UI layer is the thin one and its floor says so. It is not nothing: it stops
the untested surface growing faster than the tests for it.

### End-to-end

Three golden flows in [`.maestro/`](./.maestro/) — demo mode, add a
task, record a check-in — run via [Maestro](https://maestro.mobile.dev/).

```bash
npm run test:e2e
```

Setup and CI wiring: [`.maestro/README.md`](./.maestro/README.md).

### Database

[`supabase/tests/rls.test.sql`](./supabase/tests/rls.test.sql) is a pgTAP
suite over access control: which roles may reach each table, what realtime
publishes, and — with table privileges widened to the worst case — that
row-level security alone keeps every row to its owner.

```bash
npm run test:db
```

It builds the schema the way this README says to (`schema.sql`, then every
migration in order), runs every migration a second time to hold them to the
"safe to run repeatedly" promise, and then runs the suite. With no arguments
it starts a throwaway local Postgres in Docker on its own ports; set
`LIFEOS_DB_URL` to use a database you already run. It never touches the linked
project. CI runs it when anything under `supabase/` changes
([`.github/workflows/db.yml`](./.github/workflows/db.yml)).

Regenerate the suite after adding or removing a public table:

```bash
python3 supabase/tests/generate_rls_tests.py
```

---

## Supabase setup

1. Create a project at [supabase.com](https://supabase.com).
2. Open the **SQL editor** and run
   [`supabase/schema.sql`](supabase/schema.sql). This creates the base
   tables (`profiles`, `tasks`, `habits`, `routines`, `reflections`,
   `morning_entries`, `mood_check_ins`), an `updated_at` trigger, and
   **row-level security** scoping every row to its owner.

   `schema.sql` also creates tables for features the app no longer has
   (`wellness_checkins`, `goals`, `core_values`, `period_entries`; a migration
   adds `journal_entries`). Nothing reads or writes them, and the migrations
   close them to writes rather than dropping them, so existing projects keep
   their history. See **Removed modules** below.

3. Apply the migrations in `supabase/migrations/` **in numeric
   order**. Each file is safe to run repeatedly — they use
   `if not exists` / `add column if not exists`. The latest is
   `0047_explicit_grants_and_realtime.sql`, which is also what grants the
   signed-in role access to the app's tables: without it a new project denies
   every query, because current Supabase images no longer grant new tables to
   `anon` and `authenticated` by default.
4. Copy your project URL and anon key (**Settings → API**) into
   `.env`:

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://your-ref.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
   ```

The anon key is safe to ship in the client. It reaches no table on its own:
every table grants access to the signed-in role only, and row-level security
then scopes each row to its owner. `supabase/tests/rls.test.sql` checks both.

The placeholders in `.env.example` count as unset, so copying that file and
not editing it gives local-only mode rather than an app quietly writing to a
host that does not exist. A _partial_ configuration — one of the two filled in,
or a real key beside an untouched URL — is someone who meant to connect and
missed a line, and is refused at boot (dev throws, prod logs).

### Cross-device sync

Once the URL + anon key are in place and you sign in on both devices
with the same account, every store hydrates from Supabase on load and
writes optimistically back through the sync queue in the background.
Details: [docs/sync.md](./docs/sync.md).

### Removed modules

LifeOS used to carry six more features — Goals, Wellness check-ins, Cycle
tracking, Shopping, Medication and a Life-Alignment "Insights" screen. They were
built, then held back from the shipped scope and kept in the repo behind a
`core: false` flag: unreachable at runtime, but still compiled, still tested,
still imported by the core code in a dozen places.

They have now been removed outright — screens, stores, services, types, demo
data and their share of the research export. What that bought:

- **The core code got smaller in the places that matter.** Grace mode and the
  grace-aware streak each had a cycle-derived branch that could never fire,
  because logging a period needed a screen that was never registered. The
  affirmation pool threaded an always-empty "values" list through three call
  sites. All of it is gone rather than dormant.
- **`SyncEntity` shrank to what actually syncs.** The retired entities moved to
  `RETIRED_ENTITIES`, so a device that was offline when they went drops its
  queued ops instead of retrying them forever.
- **Cached bytes are cleaned up.** `cache.pruneRetired()` runs on load and
  deletes the orphaned `@lifeos/goals`, `@lifeos/cycle`, … entries that nothing
  would ever read or evict again.

**Nothing was dropped from the database.** The tables and their rows are
untouched; the app simply no longer reads them. Reviving a feature means
recovering it from git history (`git log -- src/screens/GoalsScreen.tsx`) rather
than flipping a flag — which is the honest cost of having removed it.

### Optional: Sentry crash reporting

Sentry is wired but **optional**. To activate:

```bash
npx expo install @sentry/react-native
# add to app.json plugins: "@sentry/react-native/expo"
# npx expo prebuild && npx expo run:ios   (Expo Go can't host native crash reporting)
```

Then set `EXPO_PUBLIC_SENTRY_DSN` in `.env`. Without it the SDK is never
imported and every call is a no-op — except a caught error in development,
which still prints to the console, because that is the one place anyone reads
it. See [ADR 0004](./docs/decisions/0004-optional-sentry.md).

---

## Architecture

See [docs/architecture.md](./docs/architecture.md) for the full
picture. Quick summary:

```
src/
├─ components/   Reusable design-system primitives
├─ features/     Feature-specific composites (TaskRow, HabitCard, IntentionPill, …)
├─ screens/      Route-level compositions
├─ navigation/   Root + auth + app + tabs
├─ store/        Zustand stores (one per domain slice)
├─ services/     Supabase client, entity services, storage, sync engine, Sentry wrapper
├─ hooks/        useTheme, useBootstrap, useDailyOverview, useReminderSync, …
├─ utils/        Dates, ids, streak math, Zod schemas, LWW merge, RHF resolver, haptics
├─ types/        Domain models + database row shapes
└─ constants/    Theme tokens (spacing, radius, motion, colours), options, presets
```

### Key ideas

- **Local-first.** Every store paints from an AsyncStorage cache on
  launch, then reconciles with Supabase in the background. Mutations
  apply optimistically. See [docs/sync.md](./docs/sync.md) and
  [ADR 0002](./docs/decisions/0002-local-first.md).
- **Auth drives navigation.** `RootNavigator` renders Splash → Auth →
  Onboarding → App purely from auth state.
- **One design system.** A single theme (light + dark) flows through
  `useTheme()`; components never hard-code colour or spacing. The
  `Profile → Design system · showcase` route (dev only) is a live
  catalogue.
- **Typed boundaries.** Snake_case DB rows are mapped to camelCase
  domain models in `services/mappers.ts`.

### Research export & phrasing

`data-science/` holds the offline analysis of the in-app research export
(loader, descriptives notebook, tests — nothing there ships in the app). The
`phrase-findings` Supabase edge function turns computed findings into one
plain-language paragraph; the app calls it via `services/phrasingService.ts`.

### Habit reminders

Habit reminders use **local notifications** (`expo-notifications`) —
each habit owns one scheduled notification keyed by a stable id, so
scheduling is idempotent. Permissions are requested only when you
enable a reminder, and all scheduling is best-effort (it fails
silently if denied). Note: local notifications are limited in **Expo
Go** (especially Android); use a development build for full reminder
support.

---

## Design direction

Calm, premium, intentional. A warm paper background, near-black ink,
soft shadows, generous spacing, and a single sage accent used only to
signal meaning. Reflective moments use a serif face to feel editorial
rather than utilitarian.

## License

All rights reserved (viewing only). See [`LICENSE`](./LICENSE).
