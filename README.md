# LifeOS

Local-first planner for tasks, habits, routines, check-ins and reflections, with analytics that won't claim more than the data supports.

[![CI](https://github.com/CarolienConradie/life-os/actions/workflows/ci.yml/badge.svg)](https://github.com/CarolienConradie/life-os/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

Built with **Expo + React Native + TypeScript**, **React Navigation**,
**Zustand**, **Supabase**, **React Hook Form** and **Zod**, with a
local-first offline-capable sync layer throughout.

> **Status: work in progress, and a personal passion project.** This is a solo
> side project I build and use in my own time, outside of client work. I use it
> every day, so it is genuinely alive rather than a demo, but it is not a
> finished commercial product: there is no public release, no store listing, and
> the roadmap is whatever I decide at the weekend. Expect rough edges and
> breaking changes.
>
> It is one of several projects I work on; most of them are open source on my
> GitHub, and I am happy to walk through any of them.

---

## Highlights

Four things here are worth a reviewer's time. Every number below comes from a
command in this repo rather than from memory.

**Last-write-wins keeps what it overwrote, on both devices.** When an edit from
another device lands on top of yours, the version that lost is recorded
alongside the row that beat it, and `Profile → Overwritten edits` offers it
back. The device that _won_ sees it too: the loser publishes the record to
`sync_conflicts` (migration 0048, owner-scoped, realtime), so the version it
never saw can be restored from either side. The race was always
resolved correctly; the gap was that `updateIfNotStale` returned
`applied: false` and all three callers dropped it, so an edit the user typed
disappeared at the next load with nothing said. Restoring is an ordinary write
with a fresh timestamp, which means it can lose its own race, and the app says
so rather than leaving that in the docs.
→ [docs/sync.md](./docs/sync.md)

**The convergence guarantee is a property, not an example.** `docs/sync.md`
promises that the later edit wins, whichever device it came from and whenever it
arrives. That sentence is now checked against 500 generated histories of two
devices editing and flushing in arbitrary order, exercising the real
`updateIfNotStale` and the real `mergeByUpdatedAt`. Removing
`.lte('updated_at', editedAt)` (the behaviour from before commit 5deebc0)
fails the property and shrinks the counterexample to three steps.
→ `src/services/syncConvergence.test.ts`

**The bundle has a ceiling the build enforces.** The screens pushed over the
tabs load the first time they are opened
([`lazyScreen.tsx`](./src/navigation/lazyScreen.tsx)), so the first screen
downloads only the entry chunk. Measured from a clean web build on 10 December
2026, gzip:

| Chunk                               | One chunk |     Split |
| ----------------------------------- | --------: | --------: |
| Entry (what the first screen needs) | 712.7 KiB | 646.1 KiB |
| All JavaScript                      | 712.7 KiB | 729.9 KiB |

The total grows a little because every chunk carries its own module wrapper;
what matters is the entry chunk, and it has its own line in
[`perf-budget.json`](./perf-budget.json). Ceilings sit 5% above the measured
figures, each with its date and reason, and `npm run perf:budget` fails the
build on the commit that goes over.

**2,121 tests across 200 suites** and 62.5% statement coverage over all of
`src` on 14 December 2026, with per-folder floors rather than one blended
number (`npm test -- --coverage` prints today's). Alongside them: a
268-assertion pgTAP suite over row-level security, a WCAG contrast guard, a
custom ESLint rule that rejects raw spacing and radius literals, and three
Maestro flows on an Android emulator.

---

## Documentation

- [Architecture](./docs/architecture.md): layers, data flow, folder
  responsibilities.
- [Sync](./docs/sync.md): the offline-first contract; how the queue,
  the engine, and LWW reconciliation fit together.
- [Architecture Decision Records](./docs/decisions/): Zustand,
  local-first, LWW, optional Sentry.
- [Contributing](./CONTRIBUTING.md): setup, workflow, conventions.
- [Demo script](./docs/DEMO.md): the 60-second walkthrough, and the
  limitations to say out loud before anyone finds them.
- [Analytics plan](./docs/ANALYTICS-PLAN.md): what the app may say about
  the dataset, and the evidence gates each finding waits behind.
- [Pipeline](./docs/pipeline.md): branches, environments, CI and the Vercel
  deploy, with what to check when devices stop syncing.
- [Day pack](./docs/day-pack.md): the offline JSON the e-ink planner reads,
  and the `day-pack` function that builds it.
- [Apple Health](./docs/health.md): how sleep, steps and heart rate get here
  from the phone, and the `health-in` function that takes them in.
- [`showcase/`](./showcase/): a static "how it works" page and component
  gallery, served on its own (`node showcase/serve.mjs`, port 8799). No
  build step and no dependency on the app; it describes the shipped
  feature set, so it needs editing when that changes.

Built on **Expo SDK 54** (React 19, React Native 0.81), compatible
with the current Expo Go from the App Store / Play Store.

The SDK is pinned there on purpose. Expo Go ships one SDK version, and a newer
SDK can only be run on a device through a custom development build, which needs
a paid Apple Developer account to install on an iPhone. Staying on 54 is what
keeps "scan the QR code and it runs on your phone" true and free. The cost is
visible in `npm audit`: most of what it reports sits in the Expo CLI and Metro,
is fixed only by SDK 57, and none of it ships in the app bundle: it is build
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

The app runs **without a backend** in a local-first "demo" mode:
every store caches to the device, so you can explore the full
interface immediately. Connect Supabase to enable real accounts and
cross-device sync.

### Scripts

| Script                   | What it does                       |
| ------------------------ | ---------------------------------- |
| `npm start`              | Start the Expo dev server          |
| `npm run ios`            | Open in the iOS Simulator          |
| `npm run android`        | Open in the Android Emulator       |
| `npm run typecheck`      | `tsc --noEmit` across the project  |
| `npm run lint`           | ESLint                             |
| `npm run lint:fix`       | ESLint with autofix                |
| `npm run format`         | Prettier                           |
| `npm run format:check`   | Prettier check (used in CI)        |
| `npm test`               | Jest                               |
| `npm run test:watch`     | Jest in watch mode                 |
| `npm run test:ci`        | Jest with coverage (used in CI)    |
| `npm run test:db`        | pgTAP access-control suite         |
| `npm run knip`           | Unused files, exports, deps        |
| `npm run build:web`      | The app's web build, to `dist/`    |
| `npm run build:web:demo` | The public demo, to `dist-demo/`   |
| `npm run perf:budget`    | Hold `dist/` to `perf-budget.json` |
| `npm run verify`         | Every check CI runs, in its order  |

### Two web builds: the app and the public demo

One codebase, split by one build-time flag:

- **The app** (`npm run build:web`, Vercel at carolien-lifeos.vercel.app) is for
  its owner and the people they invite. There is no sign-up: Welcome leads with
  **Sign in** and says accounts are invite-only, and sign-up is also turned off
  in Supabase (Authentication → Sign In / Providers → _Allow new users to sign
  up_), so the auth API refuses it too. **See it with sample data** still works.
- **The public demo** (`EXPO_PUBLIC_DEMO=1`, `npm run build:web:demo`) needs no
  account and has no backend. It opens straight into the seeded demo under the
  banner "Demo: nothing here is saved to an account.", keeps everything in
  memory on the device, and never creates a Supabase client: Supabase and push
  count as unset whatever the environment says, any use of the client throws,
  and nothing syncs, opens a realtime channel, logs usage or asks the
  `phrase-findings` function for anything. Where the plain-language summaries
  would be, it says they are off in the demo. Sign out becomes **Reset demo**.

The demo is live at [lifeos-demo-two.vercel.app](https://lifeos-demo-two.vercel.app)
(Vercel project `lifeos-demo`). It is its own Vercel project on the same repository. `vercel.json`'s
build command is `npm run build:web`, which reads `EXPO_PUBLIC_DEMO` from the
environment, so the demo project needs only that variable:

| Setting          | Demo project value                              |
| ---------------- | ----------------------------------------------- |
| Root directory   | `./` (the repository root)                      |
| Build command    | from `vercel.json` (`npm run build:web`)        |
| Output directory | from `vercel.json` (`dist`)                     |
| Environment      | `EXPO_PUBLIC_DEMO=1`, and no Supabase variables |

`metro.config.js` keeps a separate transform cache for each build: babel inlines
the flag, and Metro does not key its cache on it, so a demo build followed by an
app build could otherwise produce the demo twice. CI builds both.

## CI

Every push and PR runs typecheck, lint, format:check, tests with coverage,
unused-code detection, a web export build and its bundle budget via
[GitHub Actions](./.github/workflows/ci.yml); the `data-science/` pytest and
ruff run when that folder changes, and the pgTAP suite when `supabase/` does
([db.yml](./.github/workflows/db.yml)). A change to only docs, the showcase or
the Maestro flows skips it.

`npm install` installs a pre-push hook that runs `npm run verify` first, so a
red build is caught before the push.

## Testing

Unit tests cover the pure utilities, selectors, store mutations, and
the sync layer:

- `src/utils/lww.test.ts`: LWW merge policy.
- `src/services/syncQueue.test.ts`: durable outbox with dedupe rules.
- `src/services/syncEngine.test.ts`: flush behaviour, backoff,
  handler dispatch.
- `src/store/tasksStore.test.ts`, `habitsStore.test.ts`,
  `routinesStore.test.ts`: every mutation path and selectors.

Coverage is measured over all of `src`, and the floors in `jest.config.js` are
per folder. One blended number lets a well-covered utility absorb a whole
untested service, which is how the gap below opened in the first place.
Measured on 14 December 2026:

| Folder                                    | Statements | Floor |
| ----------------------------------------- | ---------: | ----: |
| `utils/`                                  |      94.2% |    92 |
| `store/`                                  |      82.2% |    80 |
| `constants/`                              |      88.3% |    86 |
| `services/`                               |      69.5% |    67 |
| screens, components, features, hooks, nav |      36.4% |    34 |
| **all of `src`**                          |  **62.5%** |     – |

The UI layer is the thin one and its floor says so. It is not nothing: it stops
the untested surface growing faster than the tests for it.

### End-to-end

Three golden flows in [`.maestro/`](./.maestro/) (demo mode, add a
task, record a check-in) run via [Maestro](https://maestro.mobile.dev/).

```bash
npm run test:e2e
```

Setup and CI wiring: [`.maestro/README.md`](./.maestro/README.md).

### Database

[`supabase/tests/rls.test.sql`](./supabase/tests/rls.test.sql) is a pgTAP
suite over access control: which roles may reach each table, what realtime
publishes, and (with table privileges widened to the worst case) that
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
   order**. Each file is safe to run repeatedly: they use
   `if not exists` / `add column if not exists`. Do not skip
   `0047_explicit_grants_and_realtime.sql`: it is what grants the signed-in
   role access to the app's tables, and without it a new project denies every
   query, because current Supabase images no longer grant new tables to `anon`
   and `authenticated` by default.

   Apply a migration **before** pushing the code that needs it. Pushing to
   `main` deploys production straight away, and a client that writes a column
   the database does not have yet fails every such write until the sync queue
   gives up on it.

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
host that does not exist. A _partial_ configuration (one of the two filled in,
or a real key beside an untouched URL) is someone who meant to connect and
missed a line, and is refused at boot (dev throws, prod logs).

### Cross-device sync

Once the URL + anon key are in place and you sign in on both devices
with the same account, every store hydrates from Supabase on load and
writes optimistically back through the sync queue in the background.
Details: [docs/sync.md](./docs/sync.md).

### Removed modules

LifeOS used to carry six more features: Goals, Wellness check-ins, Cycle
tracking, Shopping, Medication and a Life-Alignment "Insights" screen. They were
built, then held back from the shipped scope and kept in the repo behind a
`core: false` flag: unreachable at runtime, but still compiled, still tested,
still imported by the core code in a dozen places.

They have now been removed outright: screens, stores, services, types, demo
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
than flipping a flag, which is the honest cost of having removed it.

### Optional: Sentry crash reporting

Sentry is wired but **optional**. To activate:

```bash
npx expo install @sentry/react-native
# add to app.json plugins: "@sentry/react-native/expo"
# npx expo prebuild && npx expo run:ios   (Expo Go can't host native crash reporting)
```

Then set `EXPO_PUBLIC_SENTRY_DSN` in `.env`. Without it the SDK is never
imported and every call is a no-op, except a caught error in development,
which still prints to the console, because that is the one place anyone reads
it. See [ADR 0004](./docs/decisions/0004-optional-sentry.md).

---

## Architecture

See [docs/architecture.md](./docs/architecture.md) for the full
picture. Quick summary:

```
src/
├─ components/   Reusable design-system primitives
├─ features/     Feature-specific composites (TaskRow, HabitCard, TodayAgenda, …)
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
(loader, descriptives notebook, tests; nothing there ships in the app). The
`phrase-findings` Supabase edge function turns computed findings into one
plain-language paragraph; the app calls it via `services/phrasingService.ts`.

### Habit reminders

Habit reminders use **local notifications** (`expo-notifications`):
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

MIT. See [`LICENSE`](./LICENSE).
