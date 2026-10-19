# Routines audit

Phase 1 of [`routines.md`](./routines.md). Nothing in the code was changed to
write this. Evidence is `file:line` against `main` at `932e586`, plus a walk of
the demo on Wednesday 14 October 2026, around 13:00, at 375px (dark, then
light) and 1280px (light, then dark).

**Bugs** are ordered by how often they mislead you. **Improvements** are ranked
by _how much it changes your day_ × _effort_, with a design, the data-model
change and the migration for each. The next free migration number today is
`0061`; take it again at the moment of writing, in case another session has.

---

## Where it stands — 15 October 2026

Items 1–3 shipped in `6c14362`, item 4 in `c64c6d4`, item 5 in `79057c7`,
item 6 in `1fd0e82`, item 7 in `f74c49a` — none of them needed a migration.
Item 8 shipped in `957d93c`, after migration 0061 was applied to production.
Item 9 shipped in `a1c34e9`, item 10 in `5da14fd`, item 11 in `cb337ff`,
item 12 in `797e610`, item 13 in `61aee1c` after migration 0062 was applied to
production, item 14 in `b42928b`, item 15 in `8dfe39d` after migration 0063,
item 16 in `cc24bf2`, item 17 in `cae5d63` — the last of the list. Item 9's
reason on a skip followed, with migration 0064 applied to production first.
`npm run verify` is green; `npm run test:db` applies every migration twice on
a local stack and passes all 256 pgTAP tests.
Checked in the demo at 375px (dark and light) and 1280px (light and dark),
including the midnight case from B1 with the page clock moved forward a day.

**Item 17, spoken step names (no migration):**

- **Opt-in, this device only:** **Speak steps** in the player's controls, and
  once it's on, **Say "5 min left"** (`routineSpeech` in settings). Offered
  only where the browser can speak (`speechSynthesis`); the phone's speech
  stays on the phone.
- **In focus mode:** each step as it comes up — the first as focus opens —
  "Shower and get ready, 15 minutes": no emoji, "+" and "&" as "and". "Five
  minutes left" once per step as its countdown passes five minutes, seen live;
  not while paused, and not on a run left long ago. Nothing when the run is
  done, and speech stops as focus closes (`useStepSpeech`, `stepSpeech.ts`).
- **Once:** the same announcement isn't made twice within 30 seconds, whatever
  re-renders or remounts in between.

**Item 16, the Plan tab (no migration):**

- **A band opens its routine:** today's to run it, another day's to its page.
- **Once run, the band is the run** (`routineBands` in `utils/routineBands.ts`):
  its recorded start, on any day, and its real length — a finished run's own,
  a begun one's to its last step decided, one under way today to where the
  clock says it ends. A run left hours ago today ends at its last step rather
  than stretching across the afternoon. Before it runs, it is that day's plan:
  its start, and the length of the steps that day asks for.
- **No 45-minute guess:** with nothing to give a length, the band is short,
  dashed and labelled "length not set".
- **Its steps inside it** once the band is tall enough — each sized by its
  minutes, done ones struck through, set-aside ones saying so, emoji shown.
- **Says how it went:** "Done · 54 min", "Started 7:05 AM", "Begun, not
  finished", "instead of Morning flow" — on one line beside the name when the
  band is short.
- **An on-demand Plan B standing in** takes the replaced routine's slot, on
  the Plan tab and in Up next, until it starts.

**Item 15, a routine's own reminder (migration 0063, applied 15 Oct):**

- **In the builder's Reminder:** Off, At the start, or 5 / 10 / 15 min
  before; and, opt-in, **If it hasn't started**: a nudge 10 / 15 / 30 min
  after the start. Hidden for an on-demand routine; says why when a reminder
  can't come (routine reminders off in Settings, or no time to remind at).
- **In the plan** (`routineReminderPlan`): the reminder moves earlier by its
  lead ("Morning flow in 10 min"); off leaves this routine out; the nudge is
  its own dated item — "Not started yet. Essentials take 18 min, or Ten-minute
  reset." Starting the routine rebuilds the plan, and today's nudge goes with
  today's reminder. The account switch in Settings still covers them all.
- **Data:** `reminder jsonb` on `routines`, `{enabled, leadMinutes,
followUpMinutes?}`, checked to be an object (`0063_routine_reminder.sql`).
  Read back defensively (`parseRoutineReminder`: anything malformed falls back
  to on, at the start), and named on a write only when set or changed.
- **The routine's page** says it: "Reminder: 10 min before · a nudge 15 min
  after if not started". **Demo:** Morning flow, 10 before and a 15-minute
  nudge. The builder's plan line now reads today's steps, like every other.

**Item 14, richer steps (no migration):**

- **Behind each step's ⋯** in the builder, so the row stays one line: an
  emoji (ten to pick from, or any), a note (≤ 280 characters), a link
  (http or https only — anything else is refused), **Optional**, and days of
  its own (`StepDetailsSheet`). The ⋯ shows the emoji once there is one.
- **Shown where you run it:** the emoji before the title everywhere; the note
  and an **Open link** under the step you're on, in the player and in focus
  mode, and on the routine's page (`StepExtras`).
- **One rule for which steps a day has** (`utils/routineSteps.ts`):
  `stepsFor(routine, date)` drops a step on the days that aren't its own;
  `requiredStepsFor` drops the optional ones too, unless every step that day
  is optional. The day's state, the finish, the next step, essentials only, the
  clock, the plan's length (so a done-by's start), reminders, focus mode's
  "Step 3 of 5", and Analytics' step rates and stopping point all read it. An
  optional step is never the next step, has no Skip, and a run finishes
  without it; done, it counts.
- **Analytics (two conditions, agreed 15 Oct):** a step's done rate counts runs on its
  own days only, and where a run stopped is the first step the day asked for
  and didn't get.
- **Demo:** the meditation has 🧘, a note and a link; the shower 🚿; the stretch
  is Monday, Wednesday and Friday only; the review is optional.

**Item 13, on-demand routines (needs migration 0062):**

- **No day of its own:** the builder's days row adds **Only when I choose**;
  a day chip makes it a scheduled routine again. While it's on demand the
  "When?" section is hidden — it has no time of its own (`routinePlan` gives
  none).
- **Never due:** `isRoutineScheduledOn` is false for it, so it is never on
  Today's list or Up next, never reminded, never on the Plan tab and never a
  miss — unless it stands in for another that day, when it takes that slot.
  The same rule in Analytics (`isScheduledOn`: its rows are the days it stood
  in) and the research dataset (not counted among the day's routines due).
- **Where it lives:** its own **On demand** section on the Routines tab, open,
  and in the swap sheet, as every routine already was. Cards and its page say
  "Only when chosen".
- **Its page:** no run rate, since a rate needs days it was due; the last runs
  list both the runs it was chosen for and the days it stood in.
- **Data:** `on_demand boolean not null default false` on `routines`
  (`0062_routine_on_demand.sql`). Named on a write only when it is or was, so
  a routine that isn't on demand syncs against a database before 0062.
- **Demo:** Ten-minute reset is on demand; it used to borrow Sundays for want
  of it.

**Item 12, a routine's page (no migration):**

- **Where:** a routine's name on its card (with a ›; the rest of the card
  still opens the player), and the chart icon in the player's header
  (`RoutineDetailScreen`).
- **The plan:** type, days, length, what its time works out to, Plan B, and
  its steps with their lengths, essentials, step times and habit links.
- **The last four weeks, as Analytics reads them:** the same
  `RoutineRunCard`, fed `buildRoutineRuns`, `buildRoutineFindings`,
  `stepTimes` and `stepRates` over Analytics' default window (28 days), with
  Analytics' gates and wording. `buildRoutineFindings` speaks for the six
  busiest routines; the page hands it the routine and the routines its days
  involve (`routinesFor`), and a test holds its findings equal to Analytics'.
- **The last runs:** its last 14 days, newest first — "Done in 54 min ·
  Started 7:40 AM (planned 7:00 AM) · Set aside: Stretch & movement",
  "Stopped at step 3", "Ten-minute reset instead", "Skipped", and "Nothing
  recorded" for the days nothing was (`routineRunLog`). The dot beside each is
  the strip's weight for that outcome: one hue, never green and red.
- The analytics module is read, not changed. `describePlan` and
  `routineDaysLabel` moved to `utils/routineStatus.ts`, shared by the builder,
  the card and the page.

**Item 11, a finish summary (no migration):**

- **On the last decision,** the player and focus mode say how the run went:
  "Done in 29 min, 4 min under plan · 1 step set aside" (`runFinish` and
  `finishLine` in `utils/routineFinish.ts`), and the card says "Done in 29
  min" for the rest of the day.
- **The length is Analytics' own** (`runTiming`): start to last decision,
  pauses left out. Steps ticked in a batch with no start, a run left for
  hours, no start at all — no length, so the summary says nothing and the old
  line stands.
- **The plan is the steps done.** Essentials only is measured against the
  steps it kept, not called 13 minutes under the whole routine. With a step
  done that has no length, there is no plan to measure against, and it says
  only how long it took. Over and under are printed in the same quiet colour.
- **The cue:** the chime and haptic were already the store's (Sounds and
  Haptics settings). The finish check in focus mode now springs in — further
  on Celebrations: Full — and stays still with reduced motion, animations
  off, Celebrations off or the e-ink preview.

**Item 10, templates and duplicate (no migration):**

- **Start from**, at the top of a new routine: Morning reset, Wind-down,
  Workday start-up, Workday shut-down, Weekly reset
  (`constants/routineTemplates.ts`). A tap fills in the name, type, days and
  steps, with a line on what it is. Every step has a real length and two or
  three are essential; no template sets a time, since when a routine starts
  is yours to say. A test holds each to that and creates each through the
  store.
- **Duplicate**, the copy icon on a routine's card, opens the builder as
  "Duplicate routine" with "Morning flow (copy)" and everything filled in —
  steps, lengths, essentials, habit links, days, its time, its Plan B — and a
  fresh id on every step. Nothing is made until Save, so backing out leaves
  nothing behind (`draftFromRoutine` in `features/routines/routineDraft.ts`).

**Item 9, the rough-day offer (no migration):**

- **When:** opening a routine 15 minutes or more past its start
  (`ON_TIME_MINUTES`), or any minute past it when it has a done-by; a run under
  way heading past its done-by, or 15 minutes past its plan without one; two
  steps set aside in a row. Only a time you chose counts — a start, a done-by
  or a step's time, never the type's default — and nothing hours away from the
  plan, while paused, or on a run long since walked away from.
- **What:** one quiet card above the step, in the player and in focus mode:
  "Finishing 8 min past 8:00 AM · Essentials only · 5 min · Ten-minute reset ·
  Keep going" (`roughDayOffer` in `utils/roughDayOffer.ts`,
  `RoughDayOfferCard`). No card when the only answer would be Keep going.
  Essentials only from the card can be undone from its toast.
- **Once a run:** an option, Keep going, or carrying on (Start, a step done or
  set aside) answers it for the day — kept on this device
  (`routineOfferAnsweredOn` in settings), so a reload doesn't bring it back.
- **Fixed on the way:** setting a later step aside — essentials only does it to
  every non-essential step at once — restarted the countdown of the step you
  were on and pushed the finish out with it. The clock now ignores skips of
  steps further down (`routineClock`).
- **A reason on a skip** (built after item 17, migration 0064): once a routine
  is skipped, the player's "Skipped for today" card asks **Why? (optional)** —
  the habits' closed list (Ill, Travelling, No time, Forgot, Chose not to,
  Other, `constants/skipReasons.ts`, now shared) and a note. Asked after the
  skip, so skipping stays one tap; never preselected; tapping the chosen
  reason clears it. Undo skip takes the reason with it. The routine's page
  shows it in its last runs: "Skipped · No time · “Late night at work”".
  Stored as `skip_log` jsonb on `routines`, `[{date, reason?, note?}]`, read
  back defensively (`parseSkipLog`) and named on a write only when there is
  one. **In Analytics** (asked for 19 Oct): a "Why it was skipped" row on the
  routine's card, there and on its page, for a routine skipped in the window —
  "Of 3 skips with a reason: 2 ill, 1 travelling", how many gave none, and the
  habits' caveat that untouched days carry no reason. Counts, never a winner;
  the note is never counted (`skipReasons` in `utils/analytics/routines.ts`).

| #   | What                                         | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | One honest "today" for every routine         | `utils/routineDay.ts`: `routineDayState` (not started / in progress / stopped / done / skipped / replaced, due, counts) and `tallyRoutineDays`. The Routines tab card, the player, Today's routines, Up next and `useDailyOverview` all read it. Every store mutation reads through the daily reset, `selectRoutineById` applies it, and a write that opens a new day sends the cleared state to the server (B1). Skip and swap no longer tick every step (B2). The Routines tab folds routines not due today under **Not today** (B7). |
| 2   | Rough days recorded as they happened         | **Stop here** once a run has begun (`stopToday`, recorded as `stoppedAt` on the day's start entry). A skip or swap keeps the steps already done, and **Undo skip / Undo swap / Pick back up** puts the day back as it was (`unskipToday`, `unswapToday`, `unstopToday`), from the card, the player or a toast. **Start over** can be undone. The card's Plan B records the swap (B3, B4).                                                                                                                                               |
| 3   | Routine reminders on their days, at the plan | `routineReminderPlan`: dated reminders on the routine's own days, at `routinePlannedTime` (the second defaults table is gone, B5), left out today once started, skipped, swapped or stopped. Each carries `/?routine=<id>`; the service worker hands it to an open window and `useReminderLinks` opens the player (B6). On the phone's native path, the nearest 64 are kept.                                                                                                                                                            |

**Item 8, start at or be done by (needs migration 0061):**

- **A routine's own time:** the builder's **When?** — From its steps, Start
  at, or Done by — and a line saying what it works out to: "Starts 6:57 AM to
  be done by 8:00 AM" for an hour's routine done by eight.
- **One plan:** `routinePlan` (`utils/routineStatus.ts`) — its own start,
  else its done-by worked back from its length, else the earliest step time,
  else the type's default. `routinePlannedTime` reads it, so reminders, Up
  next, the Plan tab and every start recorded since 0045 move with it.
- **How late you're running:** before the run, the player says "Start by 6:57
  AM to be done by 8:00 AM"; once that has passed, the player and Up next say
  "Starting now finishes 8:06 AM, 6 min past 8:00 AM · Essentials 7:51 AM"
  (`planLine`). During the run, the clock's "Ends" line adds "6 min past 8:00
  AM" or "4 min to spare". Never "late"; and hours either side of a done-by —
  a morning's 8:00 seen in the evening — the comparison is left out.
- **Data:** `start_time` and `done_by` on `routines`, `HH:mm` checks
  (`0061_routine_start_and_done_by.sql`). Named on a write only when a time is
  set or changed, so a routine without one syncs against a database before
  0061 — tested (`routineTimeMapper.test.ts`). Setting a time is not safe
  before it, so the migration goes first.
- **Demo:** Morning flow is done by 8:00; Wind-down starts at 9:00 PM.

**Item 7, focus mode:**

- **Start opens it**, and the ⤢ button in the player's header opens it for a
  run under way. One step, a large countdown ring, "Then: Read · ends 7:21 PM",
  and at the bottom a big **Done** with **Skip**, **1 min** and **Pause**
  beside it (`RoutineFocus`). Everything else — Edit, Lite, Plan B, Stop
  here — is in the player, one ✕ away.
- **A layer over the player**, not a screen of its own, so the player's clock
  keeps running underneath: the chime and auto-advance work the same in focus.
  Whether it's open lives in the route's params, so crossing the desktop
  breakpoint (which re-mounts the screen) doesn't close it.
- **Keeps the screen on** with the Screen Wake Lock API, asked for again each
  time the page comes back (`useWakeLock`). Where the browser has no such API
  or refuses, the screen says "The screen may dim — keeping it awake isn't
  possible here" rather than promising it. The embedded test browser refuses
  it, so holding it is covered by tests with the API stubbed; a phone is the
  real test. The native app has no keep-awake yet and says the same.
- **Keys on a desktop:** focus opens with the keyboard on Done, so Space or
  Enter presses it, step after step; S skips, P pauses, + adds a minute, Esc
  leaves. A key with ⌘ or Ctrl is left alone (`focusKeys.ts`).
- **Reduced motion:** the ring steps instead of sweeping, and the layer appears
  without fading.
- **Not done:** iPhone's ring/silent switch can mute the chime;
  `navigator.audioSession` could change that but would also change how the app
  mixes with your music, so it is left for a test on the phone.

**Item 6, the timed player:**

- **Start** starts the clock. Ticking step 1 without it still works, but the
  start is then marked `inferred` — it is the end of step 1, not the run's
  beginning.
- **The countdown** is `routineClock` (`utils/routineClock.ts`), a pure
  function of timestamps already on the record: a step began when the step
  before it was decided, the same rule Analytics times steps by. It survives a
  reload, a locked phone and a second device. The player shows "4:32 left", a
  thin bar, and **"Ends 7:10 PM · Essentials 6:52 PM"**; a step without a
  length counts up, and the projection says "no sooner than".
- **Over time** reads "+2:10 over" in a quiet colour. A step open for over two
  hours — the line Analytics already draws for "left and come back to" — shows
  no countdown at all, only when the run ends from here.
- **Pause / Resume, +1 min, +5 min** are kept on the day's start entry
  (`pauses`, `extendMs`), so a pause on the phone is a pause on the laptop. A
  tick or skip ends an open pause.
- **At time-up**, while the player is on screen: the existing `notify` cue and a
  haptic (`stepTimeUp`). **Auto-advance** (a device setting, off by default)
  ticks the step then. A step that ran out while nobody was looking gets no late
  chime and no tick nobody saw.
- **Analytics:** `runTiming` leaves paused time out of a step's minutes and the
  run's length (`utils/analytics/routines.ts`, one helper, with a test).
- **Not in this slice:** a chime on a locked phone. The page can't play sound
  once iOS suspends it; keeping the screen awake is item 7, and a push at the
  step's end could be a backup later.

**Item 5, steps that count toward a habit (habit stacking):**

- **Linking:** each step in the builder has a habit control; the picker says
  what a tick is worth — "Counts as done for the day", "Counts one of 8",
  "Counts this step's 10 min" — and asks once how much for a habit measured in
  an amount (`StepHabitSheet`). Quit and archived habits aren't offered.
- **Ticking** the step logs the habit for today, through the same patch shapes
  the habit's own logging uses, and tags the log with the routine and step
  (`via`). **Un-ticking**, a skip over a done step, and Start over take back
  exactly that log; undoing Start over puts it back. A habit already logged by
  hand isn't logged twice and keeps its own entry. **Skipping** the step leaves
  the habit alone (`utils/habitStack.ts`, `syncStackedHabits` in the store).
- **Shown:** the habit card says **"Done in Morning flow"**; the player says
  "Counts toward Morning meditation" on the step, then "Logged for…" once
  ticked; the Routines-tab card shows the habit's icon on the step.
- **Data:** `RoutineStep.habit`, `HabitCompletion.via` and `HabitAmount.via`,
  all inside existing JSONB, so no migration. The builder now keeps any step
  field it doesn't edit, so an older device can't drop a link on save.
- **Demo:** Morning flow's Meditation step counts toward Morning meditation,
  and this morning's sit says it was done there.

**Item 4, the small ones:**

- **The finish** fires on the decision that settles the last step, skips
  included, and says what happened: "Done. 4 steps, 2 set aside." The double
  haptic on Mark done and Skip is gone (B8).
- **Editing the steps re-decides the day**: deleting the last open step
  finishes it, adding one to a finished routine takes the completion back, and
  skips on deleted steps go with them (B9).
- **Step lengths** go by the minute up to ten, then by five, so − then + puts a
  three-minute step back at three (`features/routines/stepMinutes.ts`).
- **Enter** in a step title goes on to the next step. **✕ with unsaved
  edits** asks first (any way out of the builder, not only ✕).
- **Accessibility:** each step control is a named button ("Shorter: Wake up +
  make bed, 3 minutes"); the days have roles and their full names; steps move
  up and down by screen-reader action, and by buttons on a wide screen.
- **The day chips** share the row and fit a 375px phone. The player says
  **Now** for the current step.
- **Found on the way:** turning on Essentials after a non-essential step was
  done re-filed it as skipped and overwrote its "completed" entry in the step
  log. Lite now sets aside only steps not yet decided, and leaving it takes
  back only those (`isEssentialsOnly`).
- **Demo:** Morning flow has two essential steps, so Lite mode can be seen.

**Changed on the way:**

- **The undo toast** takes an icon. A decision about the day shows an undo
  arrow; a deletion keeps the bin.
- **A correction to a start time** keeps the plan it was measured against. A
  stand-in's correction used to swap the slot it inherited for its own type's
  default.
- **Undoing a skip or swap made before this version** rebuilds the day's steps
  from the step log. The old bookkeeping ticked every step, so undoing it after
  the update would otherwise have read as a finish.
- **Demo:** this morning's Morning flow has a real start (07:05) and step log
  behind its three ticked steps.

**Worth knowing:**

- **A custom-type routine with no step times now gets no reminder.** It used to
  be nudged at an invented 09:00. Give one of its steps a time to have it
  reminded.
- **Native reminders still open Today when tapped.** The link is a web path.
- **`utils/analytics/routines.ts:195` has a stale comment.** It says skip and
  swap clear the day's start; they no longer do. Its logic still reads such a
  day correctly (a skipped or replaced day never counts as begun). It's left
  for you because that file is yours.

---

## Corrections to the prompt

- **Reminders do reach the phone now.** Known gap 2 says nothing fires on the
  web. Since `cf77cf3` (habits item 9) the push plan carries routines too:
  `reminderPlan` → `pushPlan` (`reminderScheduler.ts:251-268`, `:348-381`), sent
  by `send-reminders`. The other half of the gap still holds: a routine is
  reminded every day, whatever its days say (B6).
- **The insight exists, in Analytics only.** Known gap 8 says "if anywhere".
  `utils/analytics/routines.ts` already computes run rate, start against plan,
  finish rate once begun, where a run stops, length against plan, each step's
  done rate and each step's planned-against-usual minutes, all gated and shown
  in `RoutineRunCard`. In the demo: Morning flow "Starts on time: 33 min late",
  "How long it takes: 77 min" against 63 planned. None of it can be reached
  from the routine.
- **A routine starts when its first step is ticked, not when you begin.**
  `toggleStep` stamps `startedAt` on the first tick (`routinesStore.ts:300-312`),
  which is the _end_ of step 1. The step log is written a moment earlier than
  the start (`:296-298` before `:304`), so `runTiming` drops step 1 as a gap of
  zero or less (`analytics/routines.ts:545-548`). Step 1 is never timed, every
  start reads late by step 1's length, and "how long it takes" leaves step 1
  out. There is no Start button.
- **Step fields need no migration.** `steps` is a JSONB column passed through
  as-is (`mappers.ts:406`, `routinesService.ts:32,64`). A note, link, optional
  flag, per-step days, emoji or `habitId` is a type and UI change only. Fields
  on the routine itself (start time, done-by, on-demand, reminder settings) do
  need columns.
- **There is no "only when I choose" routine.** An empty `days` means every
  day (`types/index.ts:490`, `agenda.ts:50-52`). A Plan B therefore shows up
  as one of today's routines, and gets reminded, every day. The demo's
  Ten-minute reset works around this with `days: [0]` and a comment saying it
  is "scheduled for no day of its own" (`demoSeed.ts:908-909`). It is
  scheduled for Sundays.
- **Editing a step mid-run already works.** Walked: Morning flow at 4/6, edit
  from the player, rename the current step, save. Back at 4/6 on the renamed
  step. Step ids survive the builder (`RoutineBuilderScreen.tsx:62`,
  `:127-133`).
- **No analytics work was in progress.** The tree was clean at the start of
  this audit. Items 6 and 12 below touch `utils/analytics/routines.ts`, so
  they are flagged where they do.

---

## Bugs

### B1. Yesterday's ticks come back when the app stays open past midnight

Reproduced. Wind-down had 2 of 5 steps ticked on Wednesday. I moved the page
clock forward a day and waited for the app to roll over to Thursday. The
Routines tab correctly said **0/5**. The player opened from that same card said
**2/5**, with Wednesday's two steps ticked. One tap on "Mark done & continue"
and the Routines tab, Up next and Today all read **3/5 for Thursday**:
Wednesday's two steps had become Thursday's.

- The daily reset is applied only by `selectActiveRoutines`
  (`routinesStore.ts:576-579`). `selectRoutineById` returns the raw record
  (`:581-582`), and the player reads it (`RoutinePlayerScreen.tsx:38`).
- Every mutation reads the raw record too. `toggleStep` decides tick or
  un-tick from yesterday's `completedStepIds` (`:280-285`) and then stamps
  `lastCompletedOn` as today, so the rest of yesterday is adopted as today's.
  `skipStep` (`:385-393`) and `toggleEssentialsOnly` (`:347-365`) do the same.
- The step log and the screens then disagree: the log holds one decision for
  Thursday, the screens show three.
- `useDailyOverview` reads raw routines too, and its memo has no day in its
  dependencies (`useDailyOverview.ts:17,44-47,64`). After the rollover,
  "Today at a glance" still said Wednesday's **2/6 tasks · 2/10 habits**. That
  part also affects habits and tasks.
- The store test for this exact state (`routinesStore.test.ts:407-426`)
  checks only the log, so it passes with the leak.

It needs the app to stay open across midnight with no reload: a desktop tab
left open, a phone that never backgrounds the app, the demo, or a signed-out
device. A signed-in device that comes back from the background reloads every
store, and `load()` resets them (`:156`, `:182`; `useForegroundSync.ts:43-44`).

### B2. A swapped-out or skipped routine looks finished

`swapToday` and `skipToday` both write every step id into `completedStepIds`
as bookkeeping (`routinesStore.ts:446`, `:490`). Some surfaces know to look
past that. Others don't:

- **Routines tab card.** It has no idea of a swap (`RoutineCard.tsx:67-69`).
  After swapping Morning flow for its Plan B, the card read **"6/6 done"**,
  with a full green bar and every step ticked and struck through
  (`:88`, `:126`, `:133`). It still offered Skip and Plan B.
- **Player after a skip.** The ring says "skipped", but "All steps" shows
  every step ticked and struck through, including two that were never done.
- **Desktop sidebar and Today's progress.** `routinesCompleted` counts any
  routine at 100% (`useDailyOverview.ts:44-47`). After the swap, the sidebar
  said **"2 tasks, 2 habits, 1 routine completed"**, and the one routine was
  the swapped-out Morning flow (`WebSidebar.tsx:146-201`). The denominator is
  every active routine, whatever its days, so the Sunday-only Ten-minute reset
  counted on a Wednesday.
- **Today's routines card** gets the state right (`DashboardScreen.tsx:819-856`),
  but its caption counts the swapped one as "done": **"1 of 3 done"**.

This breaks "a routine that was swapped out must never show Routine complete"
on three surfaces.

### B3. Plan B from a Routines-tab card doesn't record the swap

The card's Plan B pill only navigates (`RoutinesScreen.tsx:194-200`). The
player's own Plan B records the swap first, and its comment explains why
navigating alone was wrong (`RoutinePlayerScreen.tsx:202-209`). Walked: I tapped
the pill on Morning flow. Ten-minute reset opened without "Running instead of
Morning flow", and Up next still showed Morning flow waiting at 7:00.

### B4. Skipping a routine after starting erases what you did; Undo skip erases the rest

Walked: Morning flow at 4/6 → **Skip today** → **Undo skip** → **0/6**, and the
start time was gone.

- `skipToday` clears the day's step log (`routinesStore.ts:454`). Four steps
  that were done stop existing in the record. The test asserts this
  (`routinesStore.test.ts:429-438`), reasoning that a skipped routine "never
  started", but the test ticks a step first.
- **Undo skip** calls `resetCompletion`, which blanks the whole day: steps,
  start and swap (`:409-433`). It doesn't put back what the skip replaced.
- While a run is under way, the only "I'm stopping" control is **Skip today**
  (`RoutinePlayerScreen.tsx:221-237`). The honest outcome, "begun, stopped at
  step 5", is already a category in Analytics (`started`). The player just
  has no button for it.

This breaks "the record of what happened is never rewritten" and "a step with
no entry is an absence".

### B5. Reminders and the plan use different times

The time a routine is reminded at and the time it is planned for come from two
functions with two defaults tables:

| Type    | Reminded at (`ROUTINE_DEFAULT_TIME`, `reminders.ts:45-50`) | Planned for and measured against (`routinePlannedTime`, `routineStatus.ts:44-61`) |
| ------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Morning | 07:30                                                      | 07:00                                                                             |
| Workday | 09:00                                                      | 09:00                                                                             |
| Evening | 18:30                                                      | 20:00                                                                             |
| Weekend | 09:30                                                      | 10:00                                                                             |
| Custom  | 09:00                                                      | none                                                                              |

So an evening routine with no step times is nudged at 18:30, sits in Up next
at 20:00, and is measured against 20:00. `routineStatus.ts:39-43` warns against
exactly this kind of second copy. `routineTime` (`reminderScheduler.ts:70-79`)
should not exist separately.

### B6. Routine reminders ignore the routine's days and swaps, and a tap lands on Today

- **Every day.** Routines go into the plan as `daily`
  (`reminderScheduler.ts:259-267`). `pushPlan` lays a daily item down on each
  of the next seven days (`:373-378`), and nothing reads `routine.days`. A
  Mon–Fri routine nudges at the weekend. The Sunday-only Ten-minute reset
  nudges daily.
- **After a swap.** "Handled today" means completed or skipped
  (`:255-258`). A routine swapped out this morning is neither, so it still
  nudges.
- **The tap.** The push carries `url: '/'` (`:364`), the service worker only
  focuses an open window (`public/sw.js:100-113`), and navigation has no
  linking config. A tap opens Today, not the routine.
- **Native.** A repeating local notification can't skip a day at all
  (`notifications.ts:120-135`).
- Settings says routines are "Timed to each routine's first step"
  (`NotificationSettingsScreen.tsx:191`). It's actually the earliest step time,
  and failing that, B5's defaults.

### B7. Routines not due today are treated as today's

The Routines tab lists every routine and doesn't split today's from the rest
(`RoutinesScreen.tsx:48-56`). It offers **Skip today** on a routine that isn't
scheduled today (Ten-minute reset on a Wednesday, `RoutineCard.tsx:97-99`).
Skipping it writes a `skippedDates` entry for a day the routine was never due,
and History and Analytics then read that as a skip. The overview's denominator
has the same problem (B2). It's the routines version of habits B1.

### B8. The finish moment rarely fires, and its copy overclaims

- `routineFinished` (celebrate cue, medium haptic) fires only when
  `completedStepIds.length >= steps.length` (`routinesStore.ts:318-321`).
  Finish a run with one step skipped, or in Lite mode, and the last tick
  plays the ordinary step sound.
- The player then says **"Beautifully done. Every step honoured."**
  (`RoutinePlayerScreen.tsx:272-275`) whether or not steps were skipped.
- **Double haptic.** "Mark done" fires `haptic.success()` itself (`:99`) and
  the store fires it again (`routinesStore.ts:320`). Skip does the same
  (`RoutinePlayerScreen.tsx:111` and `routinesStore.ts:406`).

### B9. Editing the steps doesn't re-decide the day

`saveSteps` prunes `completedStepIds` but not `skippedStepIds`, and never
recomputes `completedDates` (`routinesStore.ts:261-267`).

- Delete the last unfinished step mid-run: the player says "Routine complete"
  and History doesn't.
- Add a step to a finished routine: History says completed, and the player
  asks for the new step.
- Skipped ids left over from deleted steps inflate Up next, which counts
  `completed + skipped` (`TodayAgenda.tsx:199`) and can read "7/6 steps".

### B10. Smaller

- **Durations go in fives.** `DURATION_STEP = 5` (`DraggableStepEditor.tsx:40`,
  `:232-250`). A 1–3 minute step can't be made. Walked: the demo's
  "Wake up + make bed" (3m), pressed − then +, became 5m. The demo's own 1, 2
  and 3 minute steps (`demoSeed.ts:855`, `:879`, `:911`) can't be written in
  the builder.
- **Enter in a step title does nothing** (no `onSubmitEditing`,
  `DraggableStepEditor.tsx:184-191`), so every step costs a tap on "Add step".
  A new routine opens with two blank rows (`RoutineBuilderScreen.tsx:69`).
- **✕ discards an edited routine without asking** (`RoutineBuilderScreen.tsx:187`).
- **Accessibility.** The step's ± duration, time chip and delete controls
  aren't buttons ("generic" in the accessibility tree), and delete has no label
  (`DraggableStepEditor.tsx:192-249`). The day chips have no role or selected
  state (`RoutineBuilderScreen.tsx:260-284`). Reordering is drag only, with no
  keyboard or screen-reader way to do it (habits got arrows in their item 10).
- **Phone width.** The seven day chips need 342px in a 335px column
  (`RoutineBuilderScreen.tsx:448-456`), so Sun pokes past the gutter. The card's
  meta line wraps "~63m" onto a line of its own.
- **Start over** (the ↻ beside Edit) wipes the day with no confirmation and no
  undo (`RoutinePlayerScreen.tsx:137-147`). It's a bad target at 6am.
- **The player labels the current step "Up next"** (`RoutinePlayerScreen.tsx:279-280`).
- **One time, two formats.** The card says "Started 1:03 PM" and Today's
  routines card says "started 13:03" (`RoutineCard.tsx:92`,
  `DashboardScreen.tsx:853-856`).
- **Four progress counts.** Card: completed / all. Up next: completed + skipped
  / all. Today's routines: handled / all. Player ring: completed / all. In
  Lite mode, the ring is full while it reads "2/6".
- **Plan tab.** A routine band can't be tapped (`TimelineScreen.tsx:409`). A
  10-minute band clips its own name under the now line. An unknown length is
  drawn as 45 minutes (`:81-85`), a fourth idea of "how long" alongside
  `routineTotalMinutes` (0), Analytics' planned length and the builder's
  "auto".
- **History** shows finished, skipped and swapped routines, but not a run that
  was begun and left, even though the step and start logs know about it. It
  also shows no start time or length.
- **Demo.** Morning flow has three steps ticked today but no start and no step
  log for today (`demoSeed.ts:897-898`), so the player shows "Log start time"
  over a run in progress. No step is essential, so Lite mode never appears in
  the demo.
- The builder's desktop backdrop is a raw `rgba` (`RoutineBuilderScreen.tsx:162`).

---

## Known gaps, verified

| #   | Gap                                   | Verdict                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | No step timer                         | **Confirmed.** The player shows a step's minutes as static text (`RoutinePlayerScreen.tsx:285-301`). There's no countdown, chime, auto-advance or end time. Also no Start: the start is stamped at the end of step 1 (see Corrections).                                                                      |
| 2   | Reminders ignore days; nothing on web | **Half right.** Days are ignored (B6). On the web, routines _are_ reminded now, through push. Also: reminded after a swap, at a different time from the plan (B5), and a tap opens Today.                                                                                                                    |
| 3   | Steps are bare titles                 | **Confirmed** (`types/index.ts:420-427`). Steps are JSONB, so filling this needs no migration.                                                                                                                                                                                                               |
| 4   | Steps and habits aren't connected     | **Confirmed.** The demo has exactly this case: a "Meditation" step in Morning flow and a timed "Morning meditation" habit (`demoSeed.ts:424`). No `habitId` on a step, and nothing on a habit completion saying where it came from.                                                                          |
| 5   | No templates and no duplicate         | **Confirmed.** The builder starts from two blank rows. Habits now have starters (`constants/habitTemplates.ts`) to copy the pattern from.                                                                                                                                                                    |
| 6   | No "be done by" time                  | **Confirmed**, and wider: a routine has no start time of its own either. Its plan is its earliest step time, else the type default (`routineStatus.ts:57-61`).                                                                                                                                               |
| 7   | The player isn't a focus mode         | **Confirmed.** It's an ordinary scrolling screen with no wake lock (nothing in `src/` calls one, and `expo-keep-awake` isn't installed) and no keyboard keys on desktop. The main button sits mid-screen, and Start over sits beside Edit. On an iPhone web haptics do nothing, so sound is the only signal. |
| 8   | No per-routine insight in the routine | **Confirmed for the routine; it all exists in Analytics** (see Corrections). Tapping a routine opens the player, and there's no routine page to put it on.                                                                                                                                                   |

---

## Benchmark

| Area        | Feature                                   | life-os | Evidence                                                                                                                   |
| ----------- | ----------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| Player      | Countdown per step                        | missing | Static "15 min" (`RoutinePlayerScreen.tsx:295-299`)                                                                        |
|             | Sound / vibration at step end             | missing | Feedback only on a tap (`completionFeedback.ts`)                                                                           |
|             | Auto-advance                              | partial | "Mark done & continue" moves to the next undecided step (`nextStep`, `routinesStore.ts:626-628`); nothing advances on time |
|             | Pause / +1 min / skip                     | partial | Skip only (`RoutinePlayerScreen.tsx:109-114`)                                                                              |
|             | "Ends at" projection                      | missing | Only the plan's total "~63 min" (`:159`)                                                                                   |
|             | Full-screen focus view                    | missing | Gap 7                                                                                                                      |
| Visual time | Routine as a timeline of sized blocks     | partial | One band per routine on Plan, sized by the whole (`TimelineScreen.tsx:120-148`); steps aren't drawn                        |
|             | Running-late indicator                    | missing | Up next shows "7:00 AM Morning flow" at 13:00 with no remark; lateness only in Analytics                                   |
| Building    | Template library                          | missing | Gap 5                                                                                                                      |
|             | Duplicate                                 | missing | —                                                                                                                          |
|             | Drag-reorder                              | partial | Touch and mouse (`DraggableStepEditor.tsx`); no keyboard path                                                              |
|             | Per-step duration                         | partial | In fives only (B10)                                                                                                        |
|             | Step notes and links                      | missing | Gap 3                                                                                                                      |
|             | Icon / emoji per step                     | missing | The routine's icon comes from its type                                                                                     |
| Scheduling  | Set days                                  | have    | `RoutineBuilderScreen.tsx:249-288`, `agenda.ts:50-52`; but no "only when I choose"                                         |
|             | A start time                              | partial | Implicit: earliest step time, else a type default (`routineStatus.ts:57-61`)                                               |
|             | A deadline                                | missing | Gap 6                                                                                                                      |
|             | A reminder that respects both             | missing | B5, B6                                                                                                                     |
| Rough days  | A short version                           | have    | Essentials (`toggleEssentialsOnly`) and Plan B (`backupRoutineId`)                                                         |
|             | Swap                                      | have    | `swapToday`, `RoutineSwapSheet`, `swapLog`; except B3                                                                      |
|             | Skip with a reason                        | partial | Skip yes; reason no, unlike habits' skip sheet. `skippedDates` holds bare dates                                            |
|             | The day recorded honestly                 | partial | Step, start and swap logs; but B4                                                                                          |
| Integration | Steps that count toward habits            | missing | Gap 4                                                                                                                      |
|             | Routines as blocks in the day plan        | partial | Plan bands and Up next rows; bands can't be tapped, steps aren't shown, length guessed (B10)                               |
| Insight     | Consistency per routine                   | partial | Run rate with its range in Analytics (`analytics/routines.ts:261-300`); no streak, deliberately (see 12)                   |
|             | Average start vs planned                  | partial | Analytics only ("33 min late")                                                                                             |
|             | Average duration                          | partial | Analytics only ("77 min"), and step 1 is left out (Corrections)                                                            |
|             | Step completion rates                     | partial | Analytics only (`RoutineRunCard.tsx:137-153`)                                                                              |
| Motivation  | A satisfying finish                       | partial | Celebrate cue only when no step was skipped (B8)                                                                           |
|             | A gentle summary ("34 min, 4 under plan") | missing | —                                                                                                                          |
|             | Nothing guilt-inducing                    | have    | Copy is calm. The "Skip today" pill's danger-tinted border (`RoutinePlayerScreen.tsx:230`) is the one note of alarm        |

**What life-os has that the benchmark apps don't.** A swap is recorded as a
swap. Lite mode is a decision you can take back. Every run carries the
planned time it was measured against. Analytics states its numbers with their
ranges. The routine sits in one queue with tasks, habits and check-ins. None
of the improvements below trades these away.

---

## Reminders: how the shared system serves routines

The design built for habits holds. `reminderPlan` stays the one answer to
"what fires when"; the native scheduler and `pushPlan` both read it; any
signed-in device can upload the plan; preferences live on the account. Routines
need four changes inside that design, not a new one.

1. **Routines as dated items, like habits.** Replace the `daily` routine item
   with `routineReminderPlan(routines, now)`, which returns `at` items for the
   next seven days. Each one fires only on a day the routine is due (its days;
   not on-demand, see 13), at the plan's start (one function shared with
   `routinePlannedTime`, fixing B5). Today's is left out once the routine is
   finished, skipped, swapped or started. That also gives native the per-day
   skipping it can't do today.
2. **A tap opens the routine.** The push `url` becomes `/routine/<id>`. The
   app needs a navigation `linking` config, and the service worker should
   `navigate` an open window to that URL instead of only focusing it.
3. **Rough days in the nudge itself.** The body can carry the short ways
   through, from data the routine already has: "6 steps, about an hour.
   Essentials take 18 min · Ten-minute reset if today's short." No new field.
4. **Optional, per routine (item 15):** on/off for one routine, a lead time,
   and an opt-in "haven't started yet" follow-up N minutes after the start.
   Starting the routine removes the follow-up, because any change rebuilds the
   plan.

**Step-end chimes on a locked phone.** A page can't play sound once iOS
suspends it, and iPhone web has no vibration. Keeping the screen awake (item 7)
is what makes the chime work. Push can serve as a backup: the running step's
end goes into the plan as an `at` item, rebuilt as you advance. But the sender
runs once a minute, so it can arrive up to a minute late. Name it a nudge,
not the chime.

---

## Ranked list

Impact: how often it touches your day. Effort: S ≈ an hour or two, M ≈ a day,
L ≈ several days. The first four are the bugs above and need no migration.

| Rank | What                                                                        | Impact | Effort | Migration        |
| ---- | --------------------------------------------------------------------------- | ------ | ------ | ---------------- |
| 1    | One honest "today" for every routine, on every surface (B1, B2, B7)         | High   | S–M    | —                |
| 2    | Rough days recorded as they happened: Stop here, a real undo (B3, B4)       | High   | S      | —                |
| 3    | Routine reminders: on its days, at the plan's time, a tap opens it (B5, B6) | High   | S–M    | —                |
| 4    | The small ones (B8, B9, B10)                                                | Medium | S      | —                |
| 5    | Habit-linked steps: habit stacking (habits item 20)                         | High   | M      | — (JSONB)        |
| 6    | The timed player: Start, countdown, ends-at, chime, pause, +1 / +5          | High   | L      | — (JSONB)        |
| 7    | Focus mode: full screen, keep awake, thumb-sized, keyboard                  | High   | M      | —                |
| 8    | Start-at or done-by, and how late you're running                            | High   | M      | yes, two columns |
| 9    | The rough-day offer at the right moment                                     | Medium | S–M    | — (reasons: yes) |
| 10   | Templates and duplicate                                                     | Medium | S      | —                |
| 11   | A finish summary                                                            | Medium | S      | —                |
| 12   | A routine page with its last 14 runs                                        | Medium | M      | —                |
| 13   | On-demand routines (a Plan B with no days of its own)                       | Medium | S      | yes, one column  |
| 14   | Richer steps: note, link, optional, per-step days, emoji                    | Medium | M      | — (JSONB)        |
| 15   | Per-routine reminder settings and a "not started yet" nudge                 | Medium | S–M    | yes, one column  |
| 16   | Plan tab: tappable bands, steps inside, real length                         | Low    | M      | —                |
| 17   | Spoken step names                                                           | Low    | S      | —                |

### 1. One honest "today" for every routine

- **One read path.** A `current(id)` helper in the store applies
  `withDailyReset` before any mutation reads a routine, and `selectRoutineById`
  applies it too. Better still, the store subscribes to `todayStore` and
  resets and persists every routine once at the rollover, so the raw state is
  never stale. A test reproduces B1 as walked: yesterday's ticks, then a tick
  today; assert `completedStepIds` holds only today's.
- **One state per routine per day.** A pure
  `routineDay(routine, routines, date)` returns `notDue | notStarted | inProgress
| done | skipped | replaced | standingIn`, plus handled and total counts.
  `RoutineCard`, the player, Today's routines, Up next and `useDailyOverview`
  all read it, so B2 can't recur. Skip and swap stop writing every step into
  `completedStepIds`, since `isRoutineStoodDownOn` already settles them. The
  card draws a swapped routine the way Plan already does (dashed, "Ten-minute
  reset instead") and a skipped one as skipped. The overview counts only
  routines due today, takes skipped and swapped out of both halves, and names
  them: "1 of 2 done · 1 swapped".
- **Due today.** The Routines tab shows today's routines first and a
  collapsed **Not today (1)** below, with no Skip on those.
- `useDailyOverview` gets `today` in its dependencies. That also fixes the
  stale habit and task numbers in "Today at a glance".
- **Data model:** none. **Migration:** none.

### 2. Rough days recorded as they happened

- **Before the first step,** the pill says **Skip today**, as now. **Once a
  step is done,** it becomes **Stop here**. That leaves the rest undecided and
  closes the player, and Analytics already reads it as "begun". Skip stays in
  the ⋯ menu, and a skip after starting keeps the step and start logs instead
  of clearing them (`routinesStore.ts:454`, and the test at `:429-438` turns
  around).
- **Undo restores what was there.** A skip or swap snapshots the day's
  `completedStepIds`, `skippedStepIds`, `startedAt` and the day's log entries
  into the undo toast (`undoStore`, as delete already does). Undo puts them
  back instead of calling `resetCompletion`. **Start over** moves into the ⋯
  menu and asks first.
- **The card's Plan B pill** calls `swapToday` before navigating, the same
  path as the player and the swap sheet (B3).
- **Data model:** none. **Migration:** none.

### 3. Routine reminders: on its days, at the plan's time, a tap opens it

This is the first half of the reminders section above.

- `routineReminderPlan` returns `at` items on due days only. It leaves today
  out once the routine is started, finished, skipped or swapped, and never
  includes a routine that is only standing in.
- `routineTime` and `ROUTINE_DEFAULT_TIME` go. Reminders read
  `routinePlannedTime`, so one table of type defaults remains (B5).
- Push `url` becomes `/routine/<id>`, with a `linking` config for
  `RoutinePlayer` and a service worker that navigates the window it focuses.
- Settings copy changes to "At each routine's start, on its days".
- Tests: a Mon–Fri routine gets nothing on Saturday; a swapped one nothing
  today; the reminder time equals the planned time for every type.
- **Data model:** none. **Migration:** none.

### 4. The small ones

- The finish moment fires when every step is _handled_, with copy that says
  what happened: "Done. 4 steps, 2 set aside." Drop the double haptics.
- `saveSteps` prunes skipped ids and recomputes `completedDates`.
- Durations step by 1 under 10 minutes and by 5 above.
- Enter in a step title adds the next step and focuses it.
- ✕ with unsaved edits asks first.
- Accessibility roles and labels on the step controls, plus move-up and
  move-down arrows for keyboard and screen readers.
- Day chips sized to fit 335px.
- The player says "Now" for the current step.
- One time format everywhere.
- Demo: a start and step log for today's run, two essential steps, and
  on-demand Ten-minute reset once 13 exists.

### 5. Habit-linked steps (habit stacking, habits item 20)

A step can point at a habit. Ticking the step logs the habit for that day.
Un-ticking the step removes exactly that log. Skipping the step leaves the
habit alone.

- **Linking.** In the builder, each step gets a "Counts toward a habit"
  picker, under the step's ⋯ so the row stays fast. Quit habits aren't
  offered. A linked step shows the habit's icon in the player and on the card.
- **On tick** (in `routinesStore.toggleStep`, calling the habits store):
  - **Count habit** → `increment(habitId, today)`, which already caps at the
    target.
  - **Minutes habit** → `logAmount` with the step's real minutes from item 6's
    clock, else the step's planned minutes.
  - **Amount habit** → the amount the link carries ("1 glass = 250 ml").
  - If the habit was already complete today, nothing is added and nothing is
    claimed.
  - The habit's log entry records where it came from:
    `via: { routineId, stepId }`.
- **On un-tick:** remove that day's entries whose `via` matches. Entries you
  logged by hand stay.
- **Habit side:** the card and day sheet say **"Done in Morning flow ·
  07:14"**. The entry's `at` is the tick time, so "when habits get done" in
  Analytics stays true.
- **Edge cases.** The habit is archived or deleted: the link shows "habit no
  longer here" and logs nothing. The habit isn't due today: log it anyway,
  because it happened, and the habit's own rules decide what it counts for, as
  logging from "Not today" does now. A swap or skip of the routine ticks no
  steps, so it logs nothing.
- **Sync.** Two rows, two last-write-wins writes, each queued on failure. No
  new conflict shape.
- **Data model:** `RoutineStep.habit?: { id: ID; amount?: number }`.
  `HabitCompletion.via?` and `HabitAmount.via?`. All three live in JSONB
  arrays whose parsers keep extra fields (`mappers.ts:255-267`, `:406`).
  Check that the builder copies the whole step: it rebuilds steps field by
  field today (`RoutineBuilderScreen.tsx:62-68`, `:127-147`), which would
  silently drop new fields on save. That's the first change of this slice.
  The research export leaves `via` out.
- **Migration:** none.
- **Demo:** link "Meditation" to "Morning meditation".

### 6. The timed player

Everything here is a pure function of timestamps already stored, so it
survives a reload, the phone locking and a second device.

- **Start.** A **Start** button stamps `startedAt` through `setStartTime`,
  which exists. The first tick still stamps a start when nobody pressed Start,
  but marks it as inferred.
- **The clock.** `runClock(routine, now)` in `utils/routineClock.ts` returns
  the current step, when it began, elapsed, remaining, overrun, and two
  projections: "Ends 07:48" and "Essentials only, 07:31". The current step
  began at the latest of today's start and today's step decisions; both are
  already in `startLog` and `stepLog`. The display redraws once a second, but
  the numbers come from the clock, not a running interval.
- **Step end.** At zero, the `notify` cue (Web Audio when the page is visible;
  the existing assets on native) and a haptic where there is one. Then the
  count goes on as a gentle "+2 min", never red.
- **Controls:** **+1** / **+5**, which extend the current step, and **Pause**.
- **Auto-advance** is a device setting, off by default. It ticks the step at
  its end time only while the player is visible. If you were away, it asks
  "Still on Shower?" when you come back rather than recording a completion
  nobody saw.
- **Honest durations.** With Start, step 1 gets timed. Pauses are subtracted
  in `runTiming`. That touches `utils/analytics/routines.ts`, and needs
  coordinating with your analytics work.
- **Data model:**
  - `RoutineStart` gains `inferred?: boolean`.
  - Today's `startLog` entry carries `pausedAt?`, `pausedMs?` and
    `extendMs?: Record<stepId, number>`.
  - All of this is JSONB on the existing row, so one device's pause is the
    other's.
- **Migration:** none.
- **Tests:** the clock across reload, pause, extend, skip and overrun, from
  fixed timestamps.

### 7. Focus mode

**▶ Start** opens the player full screen, with no tab bar or sidebar.

- **Layout.** Large step name, a ring counting down, "then: Breakfast · ends
  07:48". At the bottom, in thumb reach: a large **Done**, then **Skip**,
  **+1** and **Pause**. Edit, Lite, Plan B and Stop here sit behind one ⋯.
- **Keep awake** with the Screen Wake Lock API, re-requested when the page
  becomes visible again. Native would need `expo-keep-awake`. Where the lock
  isn't available, say so once instead of pretending. Safari supports the API,
  but Home Screen apps on older iOS versions didn't keep it, so check this on
  your phone.
- **Desktop keys:** Space or Enter for done, S skip, P pause, + for a minute,
  Esc to leave.
- **Reduced motion:** the ring steps instead of sweeping.
- The ring/silent switch can mute Web Audio on an iPhone. Safari's
  `navigator.audioSession` may get around that; it's worth testing on the
  phone.
- **Data model:** none. **Migration:** none.

### 8. Start-at or done-by, and how late you're running

- **A routine gets its own time:** **Start at 06:45**, or **Done by 08:00**
  (start = done-by minus its length), or neither (as now: earliest step time,
  then the type default).
- **One function,** `routinePlan(routine) → { start, end }`, feeds
  `routinePlannedTime`, so reminders, Up next, Plan and the captured
  `plannedTime` all read it. Step times become optional; the player shows
  derived ones ("≈07:12").
- **Running late.** `lateness(routine, now)` is a pure function. In the player
  and on Today: "Starting now finishes 08:06, 6 min past 08:00 ·
  Essentials-only finishes 07:52".
- **Data model:** `startTime?: string`, `doneBy?: string` on `Routine`.
- **Migration:** `00NN_routine_start_and_done_by.sql`, adding two nullable
  `text` columns with an `HH:mm` check. Mapper, service and convergence test
  extended.
- An ordinary routine never names the columns, so syncing against a database
  without them is safe. Setting a time isn't, so the migration goes first.

### 9. The rough-day offer at the right moment

Offer the way through where it's needed, rather than a pill you have to
remember. When you open a routine 15 minutes or more past its start
(`ON_TIME_MINUTES`), when the projection passes done-by (8), or after two
skips in a row, one quiet card appears above the step: **"Running 20 min
behind. Essentials only (18 min) · Ten-minute reset · Keep going."** It's
shown once per run.

- **Optional: a reason on a skip.** A closed list, as habits have.
- **Data model:** none for the offer. Reasons need
  `skipLog?: { date; reason?; note? }[]` beside `skippedDates`.
- **Migration:** none for the offer. For reasons,
  `00NN_routine_skip_log.sql` (one JSONB column).

### 10. Templates and duplicate

"Start from" at the top of a new routine, as habits have: Morning reset,
Wind-down, Workday start-up, Workday shut-down, Weekly reset. Each gets
sensible durations, two or three essential steps, and the type and days it
implies. **Duplicate** in the card's menu copies the steps with new ids and
"(copy)". A test holds every template to real durations and creates each
through the store (`constants/routineTemplates.ts`).

- **Data model:** none. **Migration:** none.

### 11. A finish summary

On the last decision: "Done in 34 min, 4 under plan · 1 step set aside." It's
read from `runTiming` for today. When there are no times, it says nothing
rather than guessing. It's never framed as over or under in red. The
celebrate cue goes with it, honouring reduced motion and the sound setting.

- **Data model:** none. **Migration:** none.

### 12. A routine page with its last 14 runs

Tapping a routine's name (not ▶) opens a page with:

- its plan;
- a 14-day strip;
- "usually starts 07:33 (planned 07:00) · usually 77 min (planned 63)";
- "most often set aside: Healthy breakfast, 6 of 12 runs";
- the last runs, each with its start, length and skipped steps.

Days with no record say so. It reuses `buildRoutineRuns`, `runTiming` and
`buildRoutineFindings`, with Analytics' gates, so the two can't disagree.
Like habits item 3, it's a rate with its range, not a streak or strength
score: `docs/ANALYTICS-PLAN.md` refuses composite scores.

- **Data model:** none. **Migration:** none. It reads the analytics module
  without changing it.

### 13. On-demand routines

A routine with no day of its own. It runs when you choose it, or when it
stands in for another. It never appears in today's list, never nudges, and
sits in the swap sheet and in its own section on the Routines tab. The builder
adds an "Only when I choose" chip to the days row.

- **Data model:** `onDemand?: boolean`, because an empty `days` already means
  every day.
- **Migration:** `00NN_routine_on_demand.sql`, one boolean column, default
  false.
- **Demo:** Ten-minute reset becomes on-demand.

### 14. Richer steps

All of these live under the step's ⋯ sheet, so the row stays one line:

- **A note** (≤280 characters), shown under the step in the player.
- **A link** (http/https only), opened with `Linking`, for a playlist or a
  guided meditation.
- **Optional:** shown, never asked for, and an untouched optional step at the
  end is an absence, not a skip.
- **Days:** "Pack gym bag" on Mon and Wed only. On other days the step is
  hidden and counts nowhere.
- **An emoji.**

Per-step days touch every reader of "handled". One
`stepsFor(routine, date)` is used by progress, `nextStep`, `isRoutineHandled`,
`hasUnhandledStep` (`agenda.ts:55-60`) and Analytics' step rates (an
analytics-file change).

- **Data model:** `note?`, `url?`, `optional?`, `days?` and `emoji?` on
  `RoutineStep`.
- **Migration:** none (JSONB).

### 15. Per-routine reminder settings and a "not started yet" nudge

In the builder: on or off for this routine, a lead time (at the start, or 5 /
10 / 15 minutes before), and an opt-in follow-up "Haven't started? Essentials
take 18 min" N minutes after the start. All of it feeds item 3's plan.

- **Data model:** `reminder?: { enabled: boolean; leadMinutes: number;
followUpMinutes?: number }`.
- **Migration:** `00NN_routine_reminder.sql`, one JSONB column.

### 16. Plan tab

- A band opens its routine.
- Its steps are drawn as segments when it's tall enough.
- Once run, it shows the real start and length from the logs.
- It moves when you start late (it already re-times to the start today; past
  days should read `startLog`, not the plan).
- The 45-minute guess goes, in favour of `routineTotalMinutes`, or a short band
  labelled "length not set".
- **Data model:** none. **Migration:** none.

### 17. Spoken step names

An opt-in device setting. In focus mode, `speechSynthesis` speaks "Shower and
get ready, fifteen minutes" on each step, and "Five minutes left" if you want
it. Where speech isn't available, the setting is hidden.

- **Data model:** none. **Migration:** none.

---

## Things that must stay true: checked

As found in this audit.

- **`plannedTime` captured at the run, never re-derived:** held
  (`routinesStore.ts:309`, `:338`, `:511`). The reminder fires at a different
  time from the one captured (B5).
- **A swap is not a skip:** held in the record (`swapLog`; `nextCompletedDates`
  excludes swapped days, `:116-129`). Broken on the Routines tab card, the
  sidebar and Today's progress (B2), and in reminders (B6).
- **A step with no entry is an absence:** held, except that skipping after
  starting deletes entries for steps that were done (B4).
- **A skip counts as handled; Lite is essentials only:** held
  (`routineProgress`, `toggleEssentialsOnly`). The finish moment doesn't know
  it (B8).
- **The daily reset at midnight; today never leaks into tomorrow:** held for
  the lists. **Broken** for the player, every mutation and the overview (B1),
  as reproduced.
- **A custom type never renders as a uuid:** held (`fallbackRoutineTypeMeta`,
  `RoutinesScreen.tsx:66-86`).
- **Every surface agrees on what ran, when and for how long:** not held. It
  breaks on B2, B7 and B9, the four progress counts, and the four ideas of a
  routine's length (B10).
