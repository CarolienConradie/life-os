# Elevate Routines

You're working in **life-os** (Expo + React Native + TypeScript, Zustand,
Supabase, local-first sync). I use it every day: on my phone as a home-screen
PWA (carolien-lifeos.vercel.app) and on desktop web. I want Routines to be as
good as an app that does nothing but routines (Routinery, Fabulous, Tiimo,
Structured). It should be the thing that actually carries me through a
half-awake morning or a tired evening, step by step. It should also keep what
makes life-os different: rough days are planned for (Lite mode, Plan B,
swaps), and the record of what happened is never rewritten.

Change or add whatever is needed, and remove whatever gets in the way. Audit
before you build, though, and let me choose the scope.

---

## How we'll work

### Phase 1: Audit (no code changes)

1. Read every file under "What exists today" end to end, plus
   `docs/architecture.md`, `docs/sync.md` and `CONTRIBUTING.md`.
2. Start the `lifeos-web` preview, turn on demo mode, and walk through the
   **core jobs** below at phone width (375px, mobile preset) and desktop
   width. Note every bit of friction: extra taps, dead ends, unclear labels,
   anything slow, anything that breaks in dark mode.
3. Score the **benchmark** as have / partial / missing, with `file:line`
   evidence for each.
4. Verify each **known gap** below. Confirm it or correct me, because I may be
   wrong.
5. Write it all to `docs/elevate/routines-audit.md`. Bugs go first, then
   improvements ranked by _how much it changes my day_ × _effort_. Each one
   gets a short design, the data-model change it needs, and its migration if
   it has one.

Then **stop and show me the ranked list**. I'll pick what gets built.

### Phase 2: Build in vertical slices

Build one capability at a time, end to end: types → migration →
mapper/service → store → UI → tests → demo seed. Verify it in the browser at
phone and desktop width, light and dark, and show me a screenshot. Then start
the next one.

### Phase 3: Polish

Empty states, loading, undo, accessibility labels, dark mode, reduced motion,
offline behaviour, copy, and how the player feels at 6am.

---

## Core jobs (walk each one in the audit)

- Get nudged **on my phone** when a routine is due, only on its days.
- Start the routine in one tap, then be guided through it: what's now, how
  long is left, what's next, and when I'll be done.
- Get through a step without looking at the screen: a chime when its time is
  up, and auto-advance if I want it.
- Run late and adapt: drop to essentials, swap for the short version, or push
  everything back.
- Tick "Meditate" inside my morning routine and have the Meditate habit count
  it.
- Build a new routine fast from a template, or duplicate one I have.
- Edit a step mid-run without losing my place.
- Look back: do I usually start on time, how long does it really take, and
  which steps do I always skip?

---

## What exists today (learn it, don't break it)

**Screens**

- `src/screens/RoutinesScreen.tsx`
  - routines grouped by type
  - the routine for "now" highlighted via `activeRoutineType`
  - compact / comfortable density
  - tick and skip steps inline
  - delete with undo
- `src/screens/RoutineBuilderScreen.tsx`
  - name and type (built-in plus custom types)
  - days
  - steps via `DraggableStepEditor`
  - step time blocks via `TimeBlockSheet`
  - durations
  - an "essential" flag per step
  - a backup "Plan B" routine
- `src/screens/RoutinePlayerScreen.tsx`
  - the current step and "Mark done & continue"
  - skip a step
  - log or correct the start time
  - Essentials-only ("Lite") mode
  - skip the routine for today
  - swap it for another routine (`src/features/today/RoutineSwapSheet.tsx`)
  - edit from inside the player
  - a progress ring

**Model** (`Routine` in `src/types/index.ts`)

- `type`, plus `days` (empty means every day).
- Steps: `{ title, timeBlock, durationMinutes, essential }`.
- Today's state resets daily: `completedStepIds`, `skippedStepIds`,
  `startedAt`, `skippedOn`.
- History is kept:
  - `stepLog` (migration 0043)
  - `startLog`, with `plannedTime` captured _at run time_ (0045)
  - `swapLog`, `completedDates`, `skippedDates`
- `backupRoutineId`, a `durationMinutes` override, `active`.

**Store.** `src/store/routinesStore.ts`

- Mutations: toggleStep, skipStep, setStartTime, toggleEssentialsOnly,
  resetCompletion, skipToday, swapToday, saveSteps, reorderSteps.
- Selectors and helpers: `selectActiveRoutines` (it applies the daily reset),
  `routineProgress`, `nextStep`, `routineTotalMinutes`, `hasEssentialSubset`.

**Utils:** `src/utils/routineStatus.ts`, `src/utils/routineHistory.ts`,
`routineAgendaTime` in `src/features/today/agenda.ts`, and
`src/constants/routines.ts` (types, time windows, `TIME_BLOCKS`).

**Sound and haptics** already exist: `src/utils/sound.ts`, `webAudio.ts`,
`nativeAudio.ts` and `completionFeedback.ts`, and `expo-audio` is installed.

**Analytics.** `src/features/analytics/RoutineRunCard.tsx` and
`src/utils/analytics/routines.ts`. I'm actively working on these, so leave
their in-progress changes alone and keep their tests green.

**Other surfaces that read routines.** The Dashboard, Up next (`agenda.ts`),
the Plan tab (`TimelineScreen.tsx`), History and Analytics.

**Reminders.** `src/services/reminderScheduler.ts` (`routineTime` plus
`scheduleDaily`) and `src/services/notifications.ts`.

---

## Known gaps (verify each one)

1. **No step timer.** Steps have `durationMinutes`, but the player shows no
   countdown, plays no chime when a step's time is up, doesn't auto-advance,
   and never says "you'll finish at 07:42".
2. **Reminders ignore the routine's days.** `reminderScheduler.ts` schedules
   every active routine _daily_, at its earliest step time, whatever
   `routine.days` says. Nothing fires on the web at all:
   `notifications.isSupported()` is false there.
3. **Steps are bare titles.** There's no note or instruction, no link (a
   playlist, a guided meditation), no "optional" flag, and no per-step day
   rule ("pack gym bag" only on Mon/Wed).
4. **Steps and habits aren't connected.** Meditating in the morning routine
   doesn't tick the Meditate habit, so I either log it twice or it goes
   unrecorded in one of the two places.
5. **No templates and no duplicate.** Every new routine starts blank.
6. **No "be done by" time.** I can't say "I leave at 08:00" and have it work
   out when I need to start, or how late I'm running.
7. **The player isn't a focus mode.** There's no full-screen layout, no
   keep-awake on the web (Wake Lock API), and the controls aren't designed for
   half-awake thumbs.
8. **No per-routine insight inside the routine.** Usual start vs planned,
   real duration vs plan, and most-skipped steps live only in Analytics, if
   anywhere. `stepLog` timestamps already make actual step durations
   derivable.

---

## Benchmark: what the dedicated apps do

Score life-os against every row.

- **Guided player:** a countdown per step, a sound or vibration at step end,
  optional auto-advance, pause / +1 min / skip, "ends at" projection, and a
  full-screen focus view (Routinery, Tiimo).
- **Visual time:** the routine as a timeline of blocks sized by duration, and
  a running-late indicator (Tiimo, Structured).
- **Building:** a template library, duplicate, drag-reorder, per-step
  duration, step notes and links, an icon / emoji per step (Routinery).
- **Scheduling:** set days, a start time _or_ a deadline, and a reminder that
  respects both.
- **Rough days:** a short version of the routine, swap, skip with a reason.
  life-os is ahead here; keep it ahead.
- **Integration:** steps that count toward habits, and routines that sit as
  blocks in the day plan.
- **Insight:** a streak or consistency score per routine, average start vs
  planned, average duration, step completion rates.
- **Motivation:** a satisfying finish moment, a gentle summary ("done in 34
  min, 4 min under plan"), and nothing guilt-inducing.

---

## Candidate ideas (a menu, not a spec; propose better ones)

- **A timed player.**
  - Per-step countdown computed from timestamps, not a ticking interval, so it
    survives reloads, backgrounding and phone locks on the web.
  - A chime plus haptic at the end, using the existing sound cues.
  - Optional auto-advance, pause, +1 / +5 min.
  - A live "finishing at HH:mm" projection and gentle overrun display.
  - Actual step durations recorded honestly, so analytics can compare plan
    vs reality.
- **Focus mode:** full-screen, keep-awake, huge targets, a next-step preview,
  reduced-motion aware.
- **Habit-linked steps.** A step can point at a habit. Completing the step
  logs the habit for that day, and undoing the step undoes it. Skipping the
  step does _not_ skip the habit unless I say so. Coordinate with
  `docs/elevate/habits.md`: if measurable habits exist, a timed step can feed
  minutes into a timed habit.
- **Richer steps:** a note, a link, an optional flag, per-step days. Keep the
  editor fast; don't turn a step into a form.
- **Start-at or done-by scheduling,** with a running-late read in the player
  and on the Today screen ("starting now finishes at 08:06, 6 min past your
  08:00").
- **Reminders only on the routine's days,** at its start time, plus an opt-in
  "haven't started yet" nudge. On the phone, see "Shared: reminders that
  reach my phone".
- **Templates** (Morning reset, Wind-down, Workday start-up / shut-down,
  Weekly reset) plus **duplicate** and **save as template**.
- **A routine page with history:** the last 14 runs (started vs planned,
  duration vs plan, skipped steps), honest about days with no record.
- **Rough-day flow, surfaced at the right moment.** If I start late or skip
  the first two steps, offer Lite or Plan B right there.
- **Plan-tab integration:** routines as real-duration blocks that move when I
  start late.
- **Optional spoken step names** (Web Speech API), for eyes-free mornings.

---

## Things that must stay true

- `plannedTime` is captured _at the time of the run_ and never re-derived from
  today's routine shape. Editing a routine must not rewrite last month.
- A swap is not a skip. `swapToday` marks steps handled as bookkeeping, so a
  routine that was swapped out must never show "Routine complete".
- A step with no entry for a day is an absence, not a miss.
- A skip counts as "handled" for progress. Lite mode means essentials only.
- The daily reset happens through `selectActiveRoutines` at midnight. Today's
  state never leaks into tomorrow.
- A custom routine type may arrive from another device before its metadata
  does (`fallbackRoutineTypeMeta`). Never render a raw uuid.
- Routines, Dashboard, Up next, Plan, History and Analytics agree on what ran,
  when, and for how long.

---

## Shared: reminders that reach my phone

Habits, Routines and Tasks all need this. **First check whether another
session has already built it** (look in `src/services/notifications.ts`, the
service worker written by `scripts/inject-pwa.mjs`, and `supabase/functions/`).
If it exists, build on it. If it doesn't, design it once, for all three
systems, as its own slice:

- A closed PWA can't schedule local notifications, so this needs Web Push. That
  means VAPID keys, a subscriptions table with RLS (and pgTAP tests for it), a
  Supabase edge function (`supabase/functions/` already has one to copy the
  shape of), and a scheduled sender (pg_cron or similar).
- On iOS, web push only works for home-screen PWAs (iOS 16.4+), and permission
  must be requested from a user tap. Design the permission ask around that.
- `reminderScheduler.ts` stays the single source of "what should fire when".
  The web path should feed from the same computation, not fork it. Fix the
  "fires on every day" bug in that shared computation.
- Tell me the cost, any secrets I need to create, and what I have to do by
  hand before you start.

---

## Ground rules for this codebase

- **Local-first recipe.** Apply locally, persist to AsyncStorage, then sync;
  on failure, enqueue in `syncQueue`. No silent catches on the sync path.
- **A new field goes through every layer:** `types/index.ts` →
  `types/database.ts` → `services/mappers.ts` → the entity service → the
  store. Last-write-wins must still converge
  (`src/services/syncConvergence.test.ts`).
- **Prefer JSONB on the existing row** for per-entity history. That's the
  pattern `step_log`, `start_log` and `swap_log` already follow. Add a new
  table only when it earns its place.
- **Migrations**
  - Each one is a new numbered file in `supabase/migrations/00NN_*.sql`. Take
    the next free number _at the moment you write it_, because another
    session may have taken one.
  - New tables get RLS plus pgTAP coverage (`npm run test:db`).
  - I apply them to production by hand with
    `supabase db query --linked -f <file>`, never `db push`. They have to land
    **before** the client that needs them is pushed, because `main`
    auto-deploys to Vercel. Ask me before applying anything.
- **Styling.** Theme tokens only (`useTheme`, plus `spacing` / `radius` /
  `motion` from `src/constants/theme.ts`); an ESLint rule rejects raw
  spacing and radius literals. Respect `useReducedMotion` and the existing
  haptic and sound cues.
- **The web is the primary target.** Everything must work at 375px with touch
  and on desktop with a keyboard. A native-only API needs either a web path or
  an honest "not available on web" state.
- **Tests.** Pure logic goes in `utils/` or `features/<domain>/*.ts`, with a
  Jest test next to it. Timer and projection logic must be pure functions of
  timestamps so they can be tested without fake intervals. `npm run verify`
  must pass before you call anything done.
- **Demo data.** Update `src/utils/demoSeed.ts` so every new feature is visible
  in demo mode, and update `showcase/` and the docs wherever they describe the
  behaviour you changed.
- **Voice.** Comments explain _why_, like the existing ones do. Copy stays in
  the existing voice: calm, plain and honest, never guilt-tripping.
- **Git.** There may be uncommitted work in the tree that isn't yours (right
  now, analytics files). Don't modify, stage or commit it. Commit only when I
  say so: small commits, straight to `main`.

## Done means

- Every slice I picked is built end to end, with tests, a green
  `npm run verify`, and screenshots at phone and desktop width in light and
  dark.
- Nothing regressed on the other surfaces that read routines (Dashboard, Up
  next, Plan, History, Analytics).
- `docs/elevate/routines-audit.md` is updated to show what shipped, what's
  left and why.
- Any migration is listed for me with the exact command to apply it, and is
  not applied without my yes.
