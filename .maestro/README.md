# Maestro golden flows

End-to-end smoke tests for the three flows that make or break a first
impression: reach the Dashboard, add a task, record a check-in.

## Why Maestro (not Detox)

- No native config on the codebase — flows are YAML.
- Same flow file runs on iOS + Android; test IDs are the only bridge.
- Cloud runs are hosted, so CI doesn't need simulators.

Tradeoff: Maestro can't reach into RN internals, so anything that isn't
visible or touchable from the UI has to stay in Jest.

## Install

```bash
brew install --cask facebook/fb/maestro
# or:
curl -Ls "https://get.maestro.mobile.dev" | bash
```

## Run a flow

Start a dev build in a simulator, then:

```bash
# Single flow
maestro test .maestro/flows/01-demo-mode.yaml

# All flows
npm run test:e2e
```

The `test:e2e` npm script points at `.maestro/flows/` — Maestro walks
the directory and runs every `.yaml` in it.

## Flows

| File                                  | What it covers                                 |
| ------------------------------------- | ---------------------------------------------- |
| `flows/01-demo-mode.yaml`             | Welcome → demo → Dashboard renders             |
| `flows/02-add-task-and-complete.yaml` | Composer → Up Next → complete → row disappears |
| `flows/03-daily-check-in.yaml`        | Quick action → check-in screen → save          |

## Selectors

Flows target the app through stable `testID` props. The relevant ones
live at:

- `welcome-demo-button` — WelcomeScreen "Explore demo" button (a fresh
  launch lands here)
- `auth-demo-button` — the same affordance on AuthScreen
- `quick-action-{id}` — Dashboard Quick Actions: `task`, `habit`, `routine`
  (capture) and `checkin`, `gratitude`, `reflect` (record)
- `task-composer-title` — Composer title input
- `task-composer-submit` — Composer save button

The agenda rows carry no testIDs; reach them through their accessibility
labels instead (`Complete {task title}`, `{habit name}`).

Wherever a `testID` is missing, the flow falls back to a regex match on
the visible label (`assertVisible: "…"`). Prefer testIDs — they don't
break when copy changes.

## CI

Maestro Cloud runs are not wired in `.github/workflows/ci.yml` because
they require an API key + billing. When ready, add:

```yaml
- uses: mobile-dev-inc/action-maestro-cloud@v1
  with:
    api-key: ${{ secrets.MAESTRO_CLOUD_API_KEY }}
    app-file: build/lifeos.app # or .apk
```

Local runs work today; cloud is opt-in.
