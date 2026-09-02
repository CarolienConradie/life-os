# LifeOS Production Audit — Phase 1

Audit date: 2026-07-17
Scope: full `src/` tree (226 files, ~35,500 LOC), `supabase/` schema + 16 migrations.
No code was modified for this report.

> **Phase 8 verification (final):** `tsc --noEmit` clean · `eslint .` **0 warnings, 0 errors** (61 at baseline) · `prettier --check .` clean · **155 tests pass** (120 at baseline) · `npm run build:web` succeeds · app boots with no console errors. Every `any` outside genuine cross-platform/DOM escape hatches removed; dead imports/vars cleared; retired code preserved per the no-delete policy.

> **Postscript (2026-09-02): several findings below no longer apply.** The six
> retired modules (Goals, Wellness, Cycle, Shopping, Medication, Insights) have
> since been removed from the repo rather than kept behind a `core: false` flag,
> which resolves **H3** (dual route registration — the retired param list is
> gone), **M4** (the `@/features` barrel no longer pulls cycle/goals/medication
> /shopping into the initial bundle) and the "no-delete policy" caveat in the
> Phase 8 line above. This document is left as the record it was; it is not a
> live tracker.

## Baseline health

| Check              | Result                                       |
| ------------------ | -------------------------------------------- |
| `tsc --noEmit`     | ✅ clean (strict + noUncheckedIndexedAccess) |
| `jest`             | ✅ 120 tests / 14 suites pass                |
| `eslint .`         | ⚠️ 0 errors, 61 warnings                     |
| `prettier --check` | ⚠️ 5 files unformatted                       |

The foundation is better than the feature sprawl suggests. `tsconfig` is genuinely
strict, the date utilities are timezone-correct, RLS is uniformly applied, and the
sync outbox is a real design rather than a `catch {}`. The debt is concentrated in
**scope**, **day-boundary correctness**, and **the Dashboard**.

---

## THE ROOT CAUSE: no day-rollover concept ✅ FIXED (Phase 7)

Resolved by a `useTodayStore` (`store/todayStore.ts`): it holds the current local
date + time-of-day, advances on a boundary-aimed timer **and** an AppState
`active` re-check (a suspended timer can miss midnight), and re-renders
consumers. `memoSelectorByDay` recomputes date-dependent selectors on rollover;
the dashboard phase reads the store instead of the clock; and
`selectActiveRoutineNow` applies `withDailyReset` at read time. All four
symptoms below are covered by tests (`todayStore.test.ts`, `selectorCache.test.ts`).

Five separately-reported bugs are one architectural gap. The app is a daily planner
whose entire domain is keyed on `todayISO()`, but **nothing invalidates when the
calendar day changes**. Every "today" value is computed at render or at store load
and then cached against a key that has no time component.

This only manifests when the app stays open across midnight — which for a PWA tab
or a backgrounded phone app is the _normal_ case, not an edge case.

| #   | Symptom                                       | Mechanism                                                                                                                                                                                                                                                             |
| --- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Yesterday's tasks still show as "due today"   | `memoSelector` (`store/selectorCache.ts:16`) caches on the `tasks` array reference only; `selectDueToday`/`selectOverdue`/`selectHabitsDoneToday` all call `todayISO()` inside the derive, so the cache is stale until an unrelated write changes the array identity. |
| 2   | Completed routine never resets                | `withDailyReset` (`store/routinesStore.ts:52`) is applied **only** in `load()` (lines 74, 85). `selectActiveRoutineNow` reads `completedStepIds` raw. Cross midnight without a reload → yesterday's steps stay ticked and the routine is treated as already finished. |
| 3   | Evening reflection card doesn't appear at 6pm | `getTimePhase()` is called during `DashboardScreen` render with no timer; the phase only advances when something else re-renders the screen.                                                                                                                          |
| 4   | Mood check-ins land on the wrong day          | See "Mood timezone" below — a genuine data-correctness bug, not just staleness.                                                                                                                                                                                       |
| 5   | Streak/heatmap boundaries drift               | Same `todayISO()`-at-render pattern throughout `utils/streak.ts` consumers.                                                                                                                                                                                           |

**Recommended fix (Phase 7):** a single `useToday()` hook backed by a small store
that holds the current ISO date and schedules a timer to the next local midnight
(plus an AppState `active` re-check to cover backgrounded/suspended timers). Feed
that date _into_ the selectors as a parameter instead of letting them read the clock
themselves. That converts a hidden time dependency into an explicit one and makes
all five bugs testable.

Notably, `moodCheckInStore.ts:65` already does this correctly — its cache key
includes `date`. That pattern should be generalised, and `memoSelector` should be
retired or made date-aware.

---

## CRITICAL

### C1 — Mood is local-only. Every mood check-in is lost on device loss. ✅ FIXED (Phase 5)

Added `mood_check_ins` (migration 0018) with RLS + user/date indexes, a `moodService`, `'mood'` as a `SyncEntity` with engine handlers, and store-level queue fallback. Mood now survives reinstall and syncs across devices.

`store/moodCheckInStore.ts` has no service, no Supabase call, no sync queue entry.
`load()` reads AsyncStorage and stops. `'mood'` is not a member of `SyncEntity`
(`services/syncQueue.ts:19`) and there is no `mood_check_ins` table in
`supabase/schema.sql` or any migration. Mood is one of the six core experiences and
it is the only one that does not survive a reinstall.

### C2 — Mood check-ins are attributed to the wrong calendar day. ✅ FIXED (Phase 5)

`MoodCheckIn` now stores an explicit local `date` (matching the `morning_entries` / `reflections` pattern); `selectTodayMoodCheckIns` matches on it instead of the UTC timestamp prefix. Existing local-only entries are backfilled once on load by converting their stored instant to its local day. Covered by 4 tests.

`selectTodayMoodCheckIns` filters with `c.timestamp.startsWith(today)`, where
`timestamp` is `new Date().toISOString()` (**UTC**) and `today` is `todayISO()`
(**local**). These only agree in UTC±0.

- UTC-5 (US East): a mood logged 20:00 Jul 16 local is stored `2026-07-17T01:00Z` →
  it disappears from "today" and reappears tomorrow. Every evening check-in is
  misfiled.
- UTC+2 (SAST — this user's timezone): a mood logged 00:30 Jul 17 local is stored
  `2026-07-16T22:30Z` → missing from today entirely.

Fix: store an explicit local `date: ISODateString` field alongside the timestamp,
as `morning_entries` and `reflections` already do. This is the pattern the rest of
the codebase uses; mood is the outlier.

### C3 — Failed sync ops never retire and retry forever. ✅ FIXED (Phase 5)

Added `MAX_ATTEMPTS = 8` plus immediate retirement for permanently-unrunnable ops (no handler for entity/kind). Retired ops are acked off the queue and reported to Sentry with `retired: true`. Covered by 2 tests.

`syncEngine.ts:105` comments _"treat as a permanent failure so the op is retired
rather than looped forever"_ — but the code path calls `fail()`, which only
increments `attempts` and reschedules. There is no max-attempt cap anywhere in the
queue or the engine (`grep MAX_ATTEMPTS` → no matches). A poison op (schema
mismatch, deleted parent row, unknown entity/kind) retries every 30 minutes for the
life of the install, re-runs on every launch, and permanently pins the
SyncIndicator to an error state the user cannot clear. The comment describes the
intended behaviour; the implementation never had it.

---

## HIGH

### H1 — Duplicate route names across navigators make `navigate()` ambiguous.

`Goals`, `Shopping`, and `Medication` are registered in **both** `MainTabParamList`
and `AppStackParamList` (`navigation/types.ts:24-60`). Screens cast
`useNavigation<NativeStackNavigationProp<AppStackParamList>>()`, so
`navigation.navigate('Goals')` in `DashboardScreen.tsx:142` type-checks as a stack
push but at runtime React Navigation resolves the _nearest_ match — the tab. The
cast is a type-lie: TypeScript cannot catch this because the param lists were
written independently. It happens to look right only because both routes mount the
same component. Phase 2 removes most of these routes, which dissolves the problem —
but the remaining ones need one canonical home each.

### H2 — Morning and Reflection `load()` clobber local state (no LWW merge). ✅ FIXED (Phase 5)

Added `mergeByDate` (remote wins per day, local-only days preserved) and applied it in both stores. These slices have no `updatedAt`, so `mergeByUpdatedAt` didn't apply. Covered by 3 tests.

`tasksStore`/`habitsStore`/`routinesStore` all merge remote into local with
`mergeByUpdatedAt`. `morningStore.ts` and `reflectionStore.ts` instead do
`set({ entries: remote })`, discarding any local edit that hasn't synced yet. If a
reflection is written offline and the app relaunches before the queue drains, the
local copy is replaced by the stale server copy — the queued op still lands later,
so the data isn't permanently lost, but the user watches their reflection vanish
and reappear. Four stores, two different merge strategies, no stated reason.

### H3 — The Dashboard has no information architecture. ✅ FIXED (Phase 3)

Resolved by the Phase 3 rewrite: the dashboard now declares placement as data
(`left`/`center`/`right` id arrays fed to `DashboardColumns`), each card is
defined exactly once, and the column count comes from the _measured_ content
width. The hand-rolled pairing logic and every duplicated fact below are gone.
Original finding preserved for the record:

`DashboardScreen.tsx` (747 lines) shows the **same fact up to four times**:

- mood → `SummaryCard` (line 562) _and_ `InlineMoodRow` (624)
- intention → `SummaryCard` (602) _and_ `IntentionPill` (616) _and_ `MorningRitualCard`
- tasks → `SummaryCard` (579) _and_ `DashboardHero` (315) _and_ the tasks section (396) _and_ `UpNextSection` (627)

Layout is a hand-rolled pairing system: each renderer asks `isDesktop && isEnabled(x)`
and decides whether its neighbour already rendered it (`renderedAlongsideRoutine`,
`renderedAlongsideMorning`, `renderedAlongsideHabits`). Ten sections × user-ordering
× two-column pairing = combinations nobody has enumerated, and a section can silently
render twice or not at all depending on the order the user chose in
`CustomizeDashboardScreen`. This is the single strongest argument for the Phase 3
first-principles rewrite: the bug class disappears with an explicit column model.

### H4 — Nested vertical ScrollView inside the screen ScrollView. ✅ FIXED (Phase 3)

The dashboard tasks card now caps at `MAX_INLINE_TASKS` (6) rows with a
"+N more in Tasks" link instead of a nested `maxHeight: 360` `ScrollView`. No
same-axis nesting remains.

Original: `DashboardScreen.tsx:477` rendered a `maxHeight: 360` `ScrollView` with
`nestedScrollEnabled` inside `<Screen scroll>` — unreliable on Android, traps
wheel events on web, hides tasks behind an invisible scroll region.

---

## MEDIUM

### M1 — Every store re-implements the same mutation envelope.

`optimistic set → persist → if (uid && configured) try service catch enqueue` is
copy-pasted ~40 times across 15 stores (habitsStore has it 6×). Each copy is a
chance to forget the `catch`, which is exactly the bug the sync queue was built to
fix. This should be one `syncedMutation()` helper. ~400 lines collapse and the
`payload: x as unknown as Record<string, unknown>` cast (20 occurrences) gets fixed
in one place instead of twenty.

### M2 — `any` in the sync engine's handler table.

`syncEngine.ts:30-37` types every handler `(payload: any)`, which is the 4 of the
32 `any`s that matter — they sit exactly where a wrong payload shape becomes a
silent server-side failure. Fixable with a generic `EntityHandlers<T>` keyed by
entity.

### M3 — Zero `FlatList` in the app.

23 files render lists with `ScrollView` + `.map()`. Correct for the ≤20-item lists
that dominate today, but `TaskHistoryScreen` and `HabitHeatmap` grow unbounded with
use. Phase 6 asks for FlatList; recommend applying it only where a list is
genuinely unbounded rather than mechanically everywhere.

### M4 — `@/features` barrel defeats code-splitting.

`DashboardScreen` imports from the `@/features` barrel (43 re-exports), which pulls
cycle, goals, medication and shopping components into the initial web bundle even
for users who have those modules disabled. Relevant to Phase 2: disabling a feature
in navigation does not currently stop it being downloaded.

### M5 — `Card` rebuilds its style object every render.

`components/Card.tsx:29` constructs `base` (with a spread of `theme.shadow`) on
every render, unmemoised, and `Card` is the most-rendered component in the app.
Same for the `quickActions` array and `sectionRenderers` record in `DashboardScreen`,
both rebuilt per render and passed straight into children as fresh references,
which defeats any `React.memo` downstream.

### M6 — `useResponsive` subscribes per-consumer.

Each caller holds its own `useState` + `Dimensions` listener; `AppNavigator`,
`MainTabs`, `Screen` and `DashboardScreen` all call it, so one resize triggers
several independent re-render cascades. A context/`useSyncExternalStore` would
publish one value. Also: the listener is registered only on web, so `width` is
stale after a native rotation (currently harmless — only `isWide`/`isDesktop` are
consumed, and both are web-gated — but it's a trap).

---

## LOW

- **L1** ✅ FIXED (Phase 7) — `undoStore` now tracks and clears its timer, and uses a monotonic id so a same-millisecond replacement toast isn't dismissed by the previous one's timer. Also cleaned up `UpNextCard`'s completion timer. — (original) `undoStore.push` never cleared its `setTimeout`; rapid pushes leave
  orphaned timers holding closures. Harmless in practice (they no-op on a stale id),
  but it's an unbounded timer per delete.
- **L2** — 76 raw hex literals outside the theme (`RescheduleSheet`, `GoalComposer`,
  `HabitsSummary`, `QuickMoodScreen`, `CycleCalendar`, …). Also `color + '18'`
  alpha-append (`DashboardScreen:688`) instead of a token.
- **L3** — Magic numbers bypassing the `spacing` scale: `paddingHorizontal: 20`
  (`Screen.tsx`), `gap: 10`, `marginLeft: -20`, `fontSize: 10/15` inline in
  `DashboardScreen`, `padding = 16` as a raw `Card` prop default while the Dashboard
  passes `padding={4}`.
- **L4** — `width: '100%' as any` (`Screen.tsx:48`) and `transition: … as any`
  (`Card.tsx:35`) — RN-Web CSS properties that need a typed escape hatch, not `any`.
- **L5** — 61 eslint warnings; mostly unused imports left behind by earlier
  refactors (`RoutinesScreen`, `SettingsScreen`, `ShowcaseScreen`).
- **L6** — `netlify.toml` is dead (AGENTS.md says Vercel is the only target).
- **L7** — Two migrations share the `0012_` prefix (`0012_cycle.sql`,
  `0012_routine_days.sql`) — ordering between them is filesystem-dependent.

---

## Web animation bug (found in Phase 3, partially fixed)

`useNativeDriver: true` cannot run on react-native-web — the animation never
ticks and the view is frozen at its _initial_ value. For any opacity-from-0
animation that means the content is **permanently invisible on web**. This is
why `UpNextSection` (which self-wraps in `FadeInView`) rendered as blank space on
the redesigned dashboard.

Fixed in Phase 3: `FadeInView`, `UndoToast`. **Completed in Phase 6:** the
literal is gone from the codebase entirely — a single shared
`USE_NATIVE_DRIVER` constant now lives in `utils/animation.ts` and is used by
`FadeInView`, `UndoToast`, `SplashScreen`, `Checkbox`, `Skeleton`,
`SyncIndicator` and `HabitStepper`.

One further finding: even on the **JS** driver, react-native-web did not
reliably tick `Animated.spring` in testing — the habit stepper's pop stayed
frozen at `scale(0.86)`, a permanently shrunken control. Decorative animations
that shrink or hide their target are therefore gated to native, and the stepper
resets to its resting scale on any interruption. Verified: the control now
rests at `scale(1)` on web.

## What is genuinely good (do not "fix" these)

- `utils/date.ts` — correct local-timezone handling via `new Date('YYYY-MM-DDT00:00:00')`.
  Do not switch this to `Date.parse(iso)`, which would reintroduce UTC off-by-one.
- **RLS** — every one of the 10 user-owned tables has `enable row level security`
  plus an `auth.uid() = user_id` policy with `with check`, applied by a generated
  loop in `schema.sql:226` so a new table can't be added without a policy. Verified
  every migration-created table individually. No RLS gap found.
- **The habit data model already supports multi-completion.** `completedDates` is
  documented and implemented as a _multiset_, with `targetPerPeriod`,
  `completionsOn`, `periodCompletions` and `completionsInWeek` all in place and
  unit-tested. Phase 4's "3 / 8 water" requirement needs **no schema or model
  change** — only a stepper UI and an `increment`/`decrement` action, because
  `toggleDate` currently jumps between 0 and complete.
- `useBootstrap` — the eager/deferred two-wave load, gated on `enabledModules`, is a
  thoughtful piece of work.
- The sync **outbox** design, dedupe rules, and the UUID migration guard.

---

## Prioritised remediation order

1. **C2, C1** — mood correctness + persistence (data loss, happening now).
2. **C3** — retire poison sync ops (permanently broken sync indicator).
3. **Root cause** — `useToday()` day-rollover (fixes 5 symptoms incl. H-severity
   routine reset).
4. **H2** — unify store merge strategy.
5. **Phase 2 scope reduction** — biggest single reduction in surface area.
6. **H3/H4** — Dashboard rewrite (Phase 3).
7. **M1** — collapse the mutation envelope (unlocks M2 and the casts).
8. Everything else.

## Open architectural question (blocks Phase 2)

See conversation — the repo already ships a module system (`ALL_MODULES` /
`enabledModules` in `settingsStore.ts`) that does what Phase 2 asks for, without
commenting out code. Needs a decision before Phase 2 starts.
