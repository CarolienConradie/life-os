# Elevate Tasks

You're working in **life-os** (Expo + React Native + TypeScript, Zustand,
Supabase, local-first sync). I use it every day: on my phone as a home-screen
PWA (carolien-lifeos.vercel.app) and on desktop web. I want the Tasks system to
be as good as an app that does nothing but tasks (Microsoft To Do, Todoist,
Things 3), and to keep what makes life-os different. It should stay calm and
honest about what the data says, and tasks should sit alongside habits, routines
and the day plan, not in a separate silo.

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
5. Write it all to `docs/elevate/tasks-audit.md`. Bugs go first, then
   improvements ranked by _how much it changes my day_ × _effort_. Each one
   gets a short design, the data-model change it needs, and its migration if
   it has one.

Then **stop and show me the ranked list**. I'll pick what gets built.

### Phase 2: Build in vertical slices

Build one capability at a time, end to end: types → migration →
mapper/service → store → UI → tests → demo seed. Verify it in the browser at
phone and desktop width, light and dark, and show me a screenshot. Then start
the next one. Don't open five fronts at once.

### Phase 3: Polish

Empty states, loading, undo, desktop keyboard shortcuts, accessibility labels,
dark mode, reduced motion, offline behaviour, copy.

---

## Core jobs (walk each one in the audit)

- Capture a thought in under 3 seconds, from anywhere, **on the phone**.
- Plan today: choose what I'm actually doing from overdue, due and "someday"
  things, without lying about due dates.
- Work a list: tick off, reorder, reschedule what slipped.
- Break a big task into steps and see its progress.
- Set something recurring with a real-world rule: "every 2 weeks on
  Thursday", "last day of the month", "3 days after I last did it".
- Get reminded at the right moment **on my phone**.
- Find something: search, filter by category or tag, saved views.
- Review the week: what got done, and what keeps slipping.

---

## What exists today (learn it, don't break it)

**Screens**

- `src/screens/TasksScreen.tsx` (~900 lines). Header with open count and
  today's estimated time, search, a Today / Upcoming / All / Done segmented
  control, category chips (built-in plus custom), a sort sheet (due /
  priority / recently added / custom order), tag chips, saved views,
  multi-select batch complete / reschedule / delete. Drag-to-reorder only
  works in "Custom order", as a flat list.
- `src/screens/TaskDetailScreen.tsx`, `src/screens/TaskHistoryScreen.tsx`.
- `src/screens/TimelineScreen.tsx`: the "Plan" tab, a draggable day plan.

**View logic.** `src/features/tasks/taskViews.ts` is pure and tested.

- Today: Overdue / Today / Set aside today / Anytime / Completed.
- Upcoming: recurring tasks expanded 45 days ahead, grouped by day.
- All: open work by status.
- Done: grouped by the day the work _belonged to_, not the day it was ticked.

**Components** (`src/features/tasks/`)

- `TaskRow`: swipe actions, check animation.
- `TaskComposer`: a form with title, description, tags, estimate, category,
  priority, due date, repeat (with custom weekdays), exact time or day part,
  reminder toggle.
- `TaskActionsSheet`, `RescheduleSheet`, `TaskSkipSheet`,
  `RecurrenceScopeSheet` (this occurrence vs the series), `TagInput`.

**Model** (`Task` in `src/types/index.ts`)

- One `category`; `priority` is none / low / medium / high.
- `recurrence` presets plus `recurrenceDays`, and `recurrenceAnchorDay` so a
  31st-of-the-month task recovers after a short month.
- `dueDate`, `dueTime` (HH:mm or a day-part token), `reminderEnabled`.
- `completionLog`: completed / skipped / missed per occurrence, with notes.
- `overrides`: a per-occurrence patch, so one occurrence can differ without
  splitting the series.
- `tags`, `estimateMinutes`, `sortIndex`.
- DB row shapes are in `src/types/database.ts`; mapping is in
  `src/services/mappers.ts`.

**Store.** `src/store/tasksStore.ts`

- Mutations: add, update, toggle, logOccurrence, updateOccurrence,
  clearOccurrence, reschedule, reorder, remove / restore / forget
  (tombstones), completeMany / removeMany / rescheduleMany.
- Selectors: `selectDueToday`, `selectOverdue`, `selectDashboardTasks`,
  `selectAllTags`.

**Utils** (`src/utils/`): `recurrence.ts`, `taskDay.ts` (`isTaskOpenOn`,
`setAsideEntryOn`), `taskHistory.ts`, `quickParse.ts`, `tags.ts`,
`completionLog.ts`.

**Other surfaces that read the same tasks.** Every one of these must keep
agreeing with the others:

- the Dashboard Today card
- `src/features/today/agenda.ts` (the "Up next" queue that merges routines,
  tasks and habits)
- the Timeline / Plan tab
- the command palette
- History
- Analytics

**Reminders.** `src/services/reminderScheduler.ts` (one daily "Today's tasks"
nudge, plus one-off per-task reminders) and `src/services/notifications.ts`.

---

## Known gaps (verify each one)

1. **Quick add can't be reached on the phone.** `src/utils/quickParse.ts`
   already parses "email Sam tomorrow 9am #work !high 30m" (dates, times,
   category, tags, priority, recurrence, estimate). It's only wired into the
   command palette (`src/navigation/CommandPaletteHost.tsx`), and that opens
   from the desktop sidebar (`src/components/WebSidebar.tsx`).
   `TaskComposer` is a plain form with no parsing.
2. **No reminders on the web at all.** `notifications.isSupported()` returns
   false when `Platform.OS === 'web'`, so nothing fires on the PWA I actually
   use. On native, a task reminder fires once, exactly at due date + time.
   Day-part times ("Morning") never notify.
3. **No subtasks / checklist.** Task steps existed and were removed on
   2026-08-06 (commit `1824658`, no reason recorded). The `tasks.steps` JSONB
   column still exists and is always `[]`. Read that commit before proposing
   to bring steps back, and ask me what went wrong the first time.
4. **No lists, projects or sections.** There's one category per task, plus
   tags and saved filters.
5. **No start / defer date and no Someday.** "Today" means "due today". I
   can't plan a task into today without changing its due date.
6. **Recurrence is presets plus custom weekdays only.** There's no every-N
   days / weeks / months, no "2nd Tuesday" or "last day of the month", no
   repeat-from-completion, and no end condition. The habit engine already has
   nth-weekday logic (`isHabitDueOn` in `src/utils/streak.ts`).
7. **Task detail is thin.** It has a title, description, meta chips and a
   complete button. It doesn't show a recurring task's history (the
   completion log already holds it), steps or notes.
8. **Delete is inconsistent.** On the Tasks screen, delete is confirm-and-gone
   (`confirmDelete` and `batchDelete` say "This can't be undone"). The
   Dashboard, Routines and Habit detail screens use the undo store
   (`src/store/undoStore.ts`) instead.
9. **Reschedules aren't recorded,** so "this keeps slipping" can't be shown
   or acted on.

---

## Benchmark: what the dedicated apps do

Score life-os against every row.

- **Capture:** global quick add with natural language for dates, recurrence
  ("every other Tue"), project/list, label and priority. A live preview of
  what was parsed, and the keyboard stays up for rapid multi-capture
  (Todoist, Things Quick Entry).
- **Daily planning:** a "My Day" pick-list that's separate from due dates,
  clears overnight, and suggests from overdue, due and recent (To Do).
  Today / This Evening (Things).
- **Structure:** lists or projects grouped into areas, sections or headings
  within a list, checklist steps inside a task, notes (To Do, Things,
  Todoist).
- **Dates:** start date ("when") separate from the deadline, Someday, a
  Logbook (Things). A separate reminder date/time (To Do).
- **Recurrence:** every N units, monthly rules, repeat from completion
  ("every!"), end dates (Todoist, To Do).
- **Reminders:** reliable on the phone, relative ("1 hour before"), more than
  one per task, snooze.
- **Finding:** smart lists (Planned, Important, Assigned), filter queries,
  saved filters, search across notes.
- **Views:** a calendar / Upcoming week, a board view, the Logbook.
- **Speed:** keyboard shortcuts for everything on desktop, drag a task onto a
  day, multi-select.
- **Review:** a weekly review flow, plus productivity trends (Todoist Karma,
  minus the guilt).
- **Feel:** completion is satisfying, nothing nags, and an empty list feels
  like a reward.

---

## Candidate ideas (a menu, not a spec; propose better ones)

- **Quick add everywhere.** Put a capture bar on the Tasks screen and the
  Today screen on the phone, using `quickParse` with live token chips
  ("Tomorrow 9:00 · #work · !high"). Extend the parser with "every 2 weeks",
  repeat-from-completion, "in 3 days", "next week", "end of month" and
  "@evening".
- **Checklist steps** in a task: progress ("2/5") on the row, and a step can
  be promoted to a task.
- **Lists.** This is the biggest model decision: turn categories into lists
  (with optional sections), or add lists beside categories? Check what
  analytics and other surfaces read from `category` first, then bring me the
  trade-off.
- **A today plan** that's separate from due dates, with nightly reset and
  suggestions, joined up with the Plan tab so a planned task can be
  time-blocked.
- **Start date vs due date**, plus a Someday bucket.
- **Recurrence upgrade** sharing one rule engine with habits, where sensible.
- **Reminders on the phone:** see "Shared: reminders that reach my phone"
  below. Add relative and multiple reminders, and snooze.
- **A real task page:** notes with links, steps, a recurring task's
  occurrence history, how often it was rescheduled, created and completed
  dates.
- **Smart views:** Slipping (rescheduled 3+ times), No date, Unestimated,
  Planned (calendar).
- **A guided weekly review:** triage overdue (do / reschedule / someday /
  delete), preview next week, sweep Anytime.
- **Desktop power:** j/k, x, e, t and delete shortcuts, shift-click
  multi-select, drag tasks onto days in Upcoming.
- **One undo model** everywhere: an undo toast instead of confirm dialogs,
  including batch actions.

---

## Things that must stay true

- Completed ≠ skipped ≠ missed. An occurrence ticked late files under the day
  it was due, not the day it was ticked.
- Recurrence belongs to the series and can never be overridden for one date.
  Occurrences diverge only through `overrides`.
- `recurrenceAnchorDay` keeps month-end tasks from drifting.
- The Tasks screen, Dashboard, `agenda.ts` and the Plan tab must agree on what
  "today" holds (`isTaskOpenOn`). If you change the rules in one place, change
  them in all of them.
- Loading ≠ empty: keep the skeleton.
- Search stays transient. View, sort and category persist in
  `settingsStore.taskPrefs`.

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
  The web path should feed from the same computation, not fork it.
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
  pattern `completion_log`, `step_log` and `overrides` already follow. Add a
  new table only when it earns its place.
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
  haptic and sound cues in `src/utils/completionFeedback.ts`.
- **The web is the primary target.** Everything must work at 375px with touch
  and on desktop with a keyboard. A native-only API needs either a web path or
  an honest "not available on web" state.
- **Tests.** Pure logic goes in `utils/` or `features/<domain>/*.ts`, with a
  Jest test next to it. Test store mutations the way `tasksStore.test.ts`
  does. `npm run verify` must pass before you call anything done.
- **Demo data.** Update `src/utils/demoSeed.ts` so every new feature is visible
  in demo mode, and update `showcase/` and the docs wherever they describe the
  behaviour you changed.
- **Voice.** Comments explain _why_, like the existing ones do. Copy stays in
  the existing voice: calm, plain and honest, never guilt-tripping.
- **Git.** There may be uncommitted work in the tree that isn't yours. Don't
  modify, stage or commit it. Commit only when I say so: small commits,
  straight to `main`.

## Done means

- Every slice I picked is built end to end, with tests, a green
  `npm run verify`, and screenshots at phone and desktop width in light and
  dark.
- Nothing regressed on the other surfaces that read tasks (Dashboard, Up
  next, Plan, History, Analytics).
- `docs/elevate/tasks-audit.md` is updated to show what shipped, what's left
  and why.
- Any migration is listed for me with the exact command to apply it, and is
  not applied without my yes.
