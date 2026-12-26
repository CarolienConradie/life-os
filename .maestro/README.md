# Maestro golden flows

End-to-end smoke tests for the three flows that make or break a first
impression: reach the Dashboard, add a task, record a check-in.

## Why Maestro (not Detox)

- No native config on the codebase: flows are YAML.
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

The `test:e2e` npm script points at `.maestro/flows/`: Maestro walks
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

- `welcome-demo-button`: WelcomeScreen "See it with sample data" button (a fresh
  launch lands here)
- `auth-demo-button`: the same affordance on AuthScreen
- `quick-action-{id}`: Dashboard Quick Actions: `task`, `habit`, `routine`
  (capture) and `checkin`, `gratitude`, `reflect` (record)
- `task-composer-title`: Composer title input
- `task-composer-submit`: Composer save button

The agenda rows carry no testIDs; reach them through their accessibility
labels instead (`Complete {task title}`, `{habit name}`).

Wherever a `testID` is missing, the flow falls back to a regex match on
the visible label (`assertVisible: "…"`). Prefer testIDs: they don't
break when copy changes.

## CI

[`.github/workflows/e2e.yml`](../.github/workflows/e2e.yml) runs these flows on
a real Android emulator **weekly**, and on demand from the Actions tab. Not on
every push: each run does an `expo prebuild` and a Gradle build for three smoke
tests, which is minutes of runner time. Weekly catches "the app no longer
starts" long before a release, which is what these flows are for.

On `ubuntu-latest`, never macOS. GitHub bills macOS minutes at 10×, so an iOS
simulator run would spend a free allowance in a handful of builds. The flows
are platform-agnostic YAML and Android walks the same paths: the cost is that
an iOS-only regression is not caught here.

Maestro Cloud would run both platforms hosted, but needs an API key and a paid
plan, so it stays out.

## Assertions and the clock

Nothing in a flow may depend on the hour it runs at. Two did, on messages Today
no longer shows, and both failed outside the morning:

- `.*morning.*` matched the greeting only before 11:00, after that it reads
  "Good afternoon", and the morning ritual card is gone.
- `How are you.*` matched two of the three check-in prompts. The evening one was
  "How was today?", so the suite failed every evening.

Assert on something that is on the screen at every hour: a heading like
"Quick actions", a `testID`, or a regex covering every wording a string takes
(`Good (morning|afternoon|evening).*`).
