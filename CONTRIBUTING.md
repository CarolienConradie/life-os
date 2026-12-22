# Contributing

Thanks for looking. This is a personal project first, but the code is
kept tight enough that a second engineer could sit down and work.

## Setup

```bash
nvm use          # Node 22, from .nvmrc; the only version this is built on
npm install
cp .env.example .env     # add Supabase creds if you want backend sync
npm start
```

Details on running against Supabase live in the [README](./README.md).

## The workflow

Every PR must pass the same checks CI runs:

```bash
npm run verify           # typecheck, lint, format, knip, tests: what CI runs
```

Or one at a time:

```bash
npm run typecheck        # tsc --noEmit
npm run lint             # eslint, and it fails on warnings
npm run format:check     # prettier
npm test                 # jest
npm run knip             # files, exports and dependencies nothing reaches
npm run test:db          # pgTAP access control (needs Docker)
```

`npm run lint:fix` and `npm run format` fix most warnings automatically.

`npm install` also installs a **pre-push hook** that runs `npm run verify`, so
a red build is caught on your machine in seconds rather than in CI minutes
later. It switches to the Node in `.nvmrc` first when nvm is installed, so it
does not depend on which Node your shell happens to default to. To push past it once (a work-in-progress branch, say):

```bash
SKIP_SIMPLE_GIT_HOOKS=1 git push
```

## Where to add things

Read [docs/architecture.md](./docs/architecture.md) first. It names the
layer each folder owns. Common cases:

| I want to…                             | Add it to                                                             |
| -------------------------------------- | --------------------------------------------------------------------- |
| Add a new domain (e.g. "reading list") | `src/store/`, `src/services/`, `src/types/`                           |
| Add a screen                           | `src/screens/`, wire in `src/navigation/AppNavigator.tsx`             |
| Add a reusable UI element              | `src/components/`, imported directly as `@/components/<Name>`         |
| Add a domain-specific composite        | `src/features/<domain>/`                                              |
| Change design tokens                   | `src/constants/theme.ts`                                              |
| Wire a new sync entity                 | Extend `SyncEntity` in `syncQueue.ts` + `HANDLERS` in `syncEngine.ts` |

## Conventions

- **Local-first, always.** Every store mutation applies locally
  _before_ touching the network. See [docs/sync.md](./docs/sync.md).
- **Every write goes through `commitWrite`** (`src/store/commitWrite.ts`). It
  stores the op in the outbox before the engine sends it. No store calls
  Supabase to write, and nothing on the sync path catches an error silently.
- **Selectors go next to their store.** Memoise with `memoSelector`
  when consumers subscribe to them.
- **Snake_case at the DB boundary, camelCase in the app.** Mapping
  belongs in `src/services/mappers.ts`.
- **No hard-coded colours or magic numbers in screens.** Read from
  `useTheme()` and `spacing`/`radius`/`motion` in
  `src/constants/theme.ts`.
- **Comments explain the WHY.** Naming explains the WHAT. If a
  comment is describing what the next line does, delete either the
  comment or the line.

## Testing

- Store mutations: use `useStore.setState({ ... })` to seed, then call
  the mutation, then assert. See `src/store/tasksStore.test.ts`.
- Selectors: pass a synthetic state directly; they're pure.
- Sync engine: mock the service modules at the boundary with
  `jest.mock('./thingService', ...)`. See
  `src/services/syncEngine.test.ts`.

Coverage thresholds live in `jest.config.js`. They are deliberately
low; raise them as coverage grows.

## Loading the design system

`Profile → Design system · showcase` (dev builds only) walks through
every primitive with the current theme. Use it as a reference when
introducing new components. If it belongs in the gallery, add it.

## Committing

- Descriptive commit subjects, imperative mood.
- Small commits over big ones. One logical change per commit.
- Don't include `--no-verify`: pre-commit hooks exist for a reason.
