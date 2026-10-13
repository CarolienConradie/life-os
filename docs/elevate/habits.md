# Elevate Habits

You're working in **life-os** (Expo + React Native + TypeScript, Zustand,
Supabase, local-first sync). I use it every day: on my phone as a home-screen
PWA (carolien-lifeos.vercel.app) and on desktop web. I want the Habits system
to be as good as an app that does nothing but habits (Streaks, Loop Habit
Tracker, Habitify, Atoms), and to keep what makes life-os different. Its
numbers never claim more than the data supports, a skip is a decision rather
than a failure, and habits live alongside tasks, routines and check-ins.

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
5. Write it all to `docs/elevate/habits-audit.md`. Bugs go first, then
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
offline behaviour, copy, and the feel of the check itself.

---

## Core jobs (walk each one in the audit)

- Open the app and see exactly the habits that are mine to do **today**, in
  the order my day runs.
- Log a habit in one tap, including a measured one ("drank 500 ml", "read 25
  min") in at most two.
- Catch up on yesterday or last Tuesday without hunting.
- Skip honestly: ill, travelling, chose not to.
- Pause everything for a holiday.
- Build a new habit with a realistic rhythm: 3× a week, every other day, the
  first Sunday of the month, 10× a month.
- Quit something ("no phone in bed") and see how long it's been.
- Get nudged **on my phone**, only on days the habit is due.
- See whether I'm actually getting better, and get a moment of delight at a
  milestone.
- Retire a habit, and bring it back later with its history intact.

---

## What exists today (learn it, don't break it)

**Screens**

- `src/screens/HabitsScreen.tsx`: a 14-day strip for viewing and logging
  past days, a category filter, and the list. It sorts unhandled first, then
  by reminder time, then by name, with a short "linger" so the check
  animation lands before the row moves.
- `src/screens/HabitDetailScreen.tsx`: current and longest streak, this
  week, total, last 30, a heatmap, a history table, the reminder, and
  edit / archive / delete (delete has undo).

**Components** (`src/features/habits/`)

- `HabitCard`, `HabitHeatmap`, `HabitHistoryTable`, `GraceBanner`.
- `HabitStepper`: a check circle for 1× habits. For n× habits it's a progress
  ring: tap for +1, long-press for −1. Skipped days show a dashed ring.
- `HabitComposer`: name, description, icon, colour, category (plus custom),
  cadence, target, unit, reminder.
- `HabitSkipSheet`: excused skip vs owned miss, a closed reason list
  (migration 0050), and a note.

**Model** (`Habit` in `src/types/index.ts`)

- `cadence` is one of:
  - `daily`
  - `weekly`: X per Mon–Sun week
  - `specificDays`
  - `interval`: every N days from an anchor
  - `monthly`: one day of the month
  - `nthWeekday`: e.g. the last Sunday
- `targetPerPeriod`, and `unit`, which is only a display label.
- `completedDates`: a multiset of dates.
- `completionLog`: tap times from migration 0043. A completion with no entry
  has an _unknown_ time, not midnight.
- `skips`: each has `keepStreak` and a `reason`.
- `reminderTime` (HH:mm or a day part), `reminderWeekday`, `archived`.

**Engine.** `src/utils/streak.ts`

- `isHabitDueOn`, `periodCompletions`, `isPeriodComplete`.
- `currentStreak` is deliberately strict:
  - a blank scheduled day ends the run
  - an excused skip is invisible
  - today is pending
  - unscheduled days are invisible
  - grace days bridge the run (`useGraceMode`, `useGraceStreak`)
- `longestStreak`, `completionRate`.

**Other utils:** `src/utils/habitHistory.ts`, `src/utils/dayOrder.ts`
(`compareHabitsForDay`).

**Store.** `src/store/habitsStore.ts`: toggleToday, toggleDate, increment /
decrement (with an optional date), logSkip / clearSkip, setReminder, archive,
remove / restore / forget.

**Feedback.** `src/utils/completionFeedback.ts` (haptics and sound cues,
including a `streakMilestone` celebration) and `useCompletionFeedback`.

**Analytics.** `src/utils/analytics/habits.ts` reads `completedDates`,
`completionLog` and `skips`. I'm actively working on it, so leave its
in-progress changes alone. Any model change must keep it correct and its
tests green.

**Other surfaces that read the same habits.** The Dashboard
(`DashboardScreen.tsx`), the Up next queue (`src/features/today/agenda.ts`),
the Plan tab, History, Analytics and research export.

**Reminders.** `src/services/reminderScheduler.ts` and
`src/services/notifications.ts`.

---

## Known gaps (verify each one)

1. **The Habits screen ignores the schedule.** `HabitsScreen.tsx` never calls
   `isHabitDueOn`, so a Mon/Wed/Fri habit shows on Tuesday and counts toward
   "X of N today" and the day-strip dots. The Dashboard (around
   `DashboardScreen.tsx:991`) and `agenda.ts` _do_ filter by schedule, so the
   two screens disagree about the same day.
2. **Units are labels only.** "Read 30 min" means 30 taps on the ring. There's
   no way to enter an amount, and no timer.
3. **Reminders ignore cadence.**
   - `specificDays`, `interval`, `monthly` and `nthWeekday` habits get a
     notification _every day_, because `reminderScheduler.ts` only branches
     on weekly vs daily.
   - Each habit gets one reminder time.
   - Nothing fires on the web at all: `notifications.isSupported()` is false
     there.
4. **Archived habits vanish.** Nothing lists them, and nothing un-archives
   them.
5. **No manual order and no time-of-day sections,** even though day-part
   tokens (morning / afternoon / evening) already exist on `reminderTime`.
6. **Frequency is limited.** There's no "10× a month" and no "3× in any 7
   days". `monthly` means one specific date.
7. **No quit / avoid habits.** There's no "days since" and no best gap.
8. **No note on a check-in** and no pause / holiday mode (only per-day skips).
   There's also no start date or challenge length ("30 days of…").
9. **The streak is the only headline number.** One owned miss after a
   60-day run shows 0. Nothing forgiving-but-honest sits beside it, such as a
   habit-strength score.

---

## Benchmark: what the dedicated apps do

Score life-os against every row.

- **Today list:** only what's due today, grouped by time of day (morning /
  afternoon / evening / anytime), in a manual order, with done items easy to
  undo (Habitify, Streaks).
- **Habit types:** yes/no, count, **measurable with units and "at least / at
  most"** (Loop, Habitify), **timed** with a built-in timer (Streaks,
  Habitify), and **negative / quit** habits (Streaks).
- **Frequency:** daily, specific days, every N days, X per week, X per
  month, X in N days (Loop).
- **Logging:** one tap, entering a value, editing any past day from a
  calendar, adding a note to a check-in (Habitify, Way of Life).
- **Honesty about breaks:** skip vs fail (Way of Life), an Off / vacation mode
  (Habitify), and "never miss twice" framing (Atoms).
- **Progress:** current and best streak, a **habit-strength score** where one
  miss dents the score instead of zeroing it (Loop), completion rate, a
  year heatmap, a monthly calendar, trends.
- **Reminders:** several per habit, only on due days, and reliable on the
  phone.
- **Motivation:** milestone celebrations, identity framing ("I'm someone
  who…") and habit stacking ("after coffee…") (Atoms).
- **Lifecycle:** archive and restore, a start date, challenges with an end,
  templates for common habits.

---

## Candidate ideas (a menu, not a spec; propose better ones)

- **A due-aware today list** with a collapsed "Not today" section. Use _one_
  shared selector so the Habits screen, the Dashboard, Up next and the Plan
  tab can't disagree again.
- **Time-of-day sections** plus a manual order.
- **Measurable habits.** Log a value from a number pad or quick-add chips, set
  at-least / at-most targets, and make the unit real. Existing count habits
  keep working unchanged. Think hard about the model: values on
  `completionLog` entries vs a new field, and what that means for
  `completedDates`, streaks and analytics. Bring me the trade-off.
- **Timed habits.** Run a timer from the habit and feed the minutes into the
  value. Compute it from timestamps, not a ticking interval, so it survives
  reloads and backgrounding on the web.
- **Flexible frequency** (X per month, X in N days) with an "on pace" read
  ("2 of 3 this week, 3 days left").
- **Quit habits:** log a slip, see days since and your best gap. Get the
  streak semantics right for the inverted case.
- **Reminders** only on due days, several per habit, and an opt-in "not done
  yet" evening follow-up. On the phone, see "Shared: reminders that reach my
  phone".
- **Habit strength beside the streak, never instead of it.** Explain it in
  one plain sentence.
- **Check-in notes,** shown in the history table.
- **Pause / holiday mode** for a date range. Decide with me whether it writes
  excused skips or is its own range. Analytics must be able to tell "paused"
  from "skipped".
- **An Archived list** with restore. Challenges with a start, an end and a
  goal.
- **Milestones** (7 / 30 / 66 / 100 days) through the existing
  `completionFeedback`. A year heatmap and a tap-to-edit month calendar on
  the detail screen.
- **Templates / starter habits** in the composer.
- **Habit stacking and routines.** A routine step that ticks a habit is
  planned in `docs/elevate/routines.md`. If that has shipped, surface it here
  ("done in Morning reset"). If not, design the habit side so it can plug in.
- **PWA app badge** (`navigator.setAppBadge`) with today's remaining count,
  if it reads as calm rather than nagging.

---

## Things that must stay true

- Absent ≠ missed. An excused skip ≠ an owned miss. An unknown completion time
  ≠ midnight.
- `currentStreak` is strict on purpose: the comment in `streak.ts` explains
  why the forgiving rule was removed. Any gentler measure sits _beside_ the
  streak and never redefines it.
- Skip reasons stay a closed list, with `other` plus the note covering the
  rest. A skip recorded before reasons existed has _no_ reason, which is not
  the same as `other`.
- Logging a past day must never rewrite how other days read.
- The Habits screen, Dashboard, Up next, Plan, History and Analytics all agree
  on what was due, done and skipped on any given date.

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
  "fires every day" cadence bug in that shared computation.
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
  pattern `completion_log`, `skips` and `step_log` already follow. Add a new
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
  Jest test next to it. Streak and cadence changes need property-style
  coverage of edge cases: month ends, DST, week boundaries, catch-up logging.
  `npm run verify` must pass before you call anything done.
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
- Nothing regressed on the other surfaces that read habits (Dashboard, Up
  next, Plan, History, Analytics, research export).
- `docs/elevate/habits-audit.md` is updated to show what shipped, what's left
  and why.
- Any migration is listed for me with the exact command to apply it, and is
  not applied without my yes.
