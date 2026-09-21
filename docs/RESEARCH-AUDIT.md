# LifeOS as a Research Instrument — Phase 1 Audit

Audit date: 2026-08-26
Scope: `supabase/schema.sql` + 36 migrations; `src/types`, `src/store`, `src/services`,
`src/screens`, `src/features`, `src/hooks`, `src/utils`, `src/navigation`.
**No code was modified for this report.**

Baseline health at audit time: `tsc --noEmit` clean.

> **Status (2026-09-01):** Phases 0–6 (§10) are implemented and migrations
> 0037–0043 are applied to the live project. **The instrument is finished:
> collect, export, view, analyse.** Only Phase 7 (deferred until the baseline
> shows it is needed) remains. See the "landed" sections at the foot of §10.
>
> Everything below the status block is the audit **as written on the audit
> date** — a point-in-time record, deliberately not rewritten as the code
> moves. Three things named in it have since changed: the standalone research
> screen was folded into Analytics, `QuickLog` (an orphaned wellness writer)
> was deleted, and the modules this document calls "retired (unreachable at
> runtime)" — Wellness, Goals, Values, Cycle, Shopping, Medication — have since
> been **removed outright**: screens, stores, services, types and their types
> in `database.ts`. Their tables keep their rows and their owners can still
> read them, but nothing in the app queries them.

Purpose: determine what LifeOS already measures, where wellbeing concepts are
conflated, and the minimum change needed to make it a trustworthy longitudinal
instrument for a personal Human Flourishing baseline (14–30 days, measure only).

---

## 0. The single most important structural fact

`navigation/types.ts` splits routes into **core** and **retired**. Retired
screens, stores, services and tests all still exist and compile, but their
routes are **not registered in `AppNavigator`**, so nothing can reach them.

The six core experiences are: **Habits, Routines, Tasks, Mood, Morning Review,
Evening Reflection**.

Retired (unreachable at runtime): `Wellness`, `Analytics`, `WeeklyReview`,
`AlignmentMap`, `Goals`, `Values`, `Cycle`, `DailyOverview`, `Shopping`,
`Medication`, `CustomizeDashboard`, `More`.

**Consequence for research:** `wellness_checkins` — the one table that already
holds daily 1–10 mood/energy/focus/stress/sleep — has **no live write path**.
Its only writers are `WellnessScreen` (retired) and `features/today/QuickLog.tsx`
(imported by nothing). It is a frozen historical series.

Meanwhile the entire analytics engine (`utils/insights.ts` → `buildDayData`,
`trendSeries`, `lifeAlignmentScore`, `moodVsProductivity`) reads
`wellness_checkins` as its **primary** mood/energy/stress source. So the analysis
layer is reading a stream that is no longer fed, and its output silently degrades
to nulls for every day since retirement.

This is the fact that determines the whole design: **the new research state
measurements must live in the two live rituals (Morning Review, Evening
Reflection), not in a revived wellness screen.**

---

## 1. EXISTING LIFEOS DATA MODEL

### 1.1 Wellbeing / state tables

| Table               | Grain                               | Key columns                                                                                                                | Time integrity                                                                           | Live writer?                                                       |
| ------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `wellness_checkins` | 1 row / day, `unique(user_id,date)` | `mood`,`energy`,`focus`,`stress`,`sleep_quality` all **NOT NULL 1–10**, `note`                                             | `date` only. No `updated_at`, no `recorded_at`, no timezone                              | ❌ retired                                                         |
| `morning_entries`   | 1 row / day, `unique(user_id,date)` | `gratitude_list[]`, `affirmations_used[]`, `custom_affirmations[]`, `daily_intention`                                      | `date` + `created_at` (client-supplied, pinned to first save)                            | ✅ MorningMindsetScreen                                            |
| `reflections`       | 1 row / day, `unique(user_id,date)` | `intention_lived` (yes/partly/no), `went_well`, `challenged`, `learned`, `note`                                            | same                                                                                     | ✅ ReflectionScreen                                                |
| `mood_check_ins`    | **append-only, many / day**         | `mood` **1–5**, `emotions[]`, `emotion_levels` jsonb, `energy` 1–10, `stress` 1–10, `note`, `cause`, `action` (deprecated) | **`date` (local day) + `logged_at` (instant)** — the only table that does this correctly | ✅ QuickMoodScreen / InlineMoodRow                                 |
| `journal_entries`   | append-only                         | `title`, `body`                                                                                                            | `date`                                                                                   | ❌ feature removed (commit `cf51d2b`); table deliberately retained |
| `period_entries`    | 1 row / cycle                       | `flow`, `symptoms[]`, plus **cycle-level** `sleep_quality`/`energy`/`mood`                                                 | `start_date`/`end_date`                                                                  | ❌ retired                                                         |

### 1.2 Behaviour tables

**`habits`** — `completed_dates text[]` is a **multiset** of ISO dates (one entry
per logged completion, so a date repeats when `target_per_period > 1`).
`skips jsonb` = `[{date, keepStreak, note, createdAt}]` where `keepStreak: true`
is an excused skip and `false` an owned miss. Cadence is fully specified:
`cadence`, `target_per_period`, `schedule_days[]`, `interval_days` +
`interval_start_date`, `month_day`, `nth_week` + `nth_weekday`. Plus `archived`,
`linked_goal_ids[]`, `unit`.

**`routines`** — `steps jsonb` (ordered `{id,title,timeBlock?,durationMinutes?,essential?}`),
`completed_step_ids[]` and `skipped_step_ids` and `started_at` are **today-only
and destroyed by `withDailyReset`** (`store/routinesStore.ts:78`), `completed_dates[]`
and `skipped_dates[]` are the durable day-level history, `days[]` gives the
schedule, `last_completed_on`, `active`.

**`tasks`** — the best-instrumented behaviour stream. `due_date` (planned),
`completed` + **`completed_at timestamptz`** (real completion timing),
`completion_log jsonb` (per-occurrence outcomes for recurring series),
`overrides jsonb` (per-occurrence edits), `category`, `priority`, `recurrence`,
`recurrence_days[]`, `recurrence_anchor_day`, `sort_index`.

**`goals`** — `horizon` (vision→week), `value_id`, `parent_goal_id`,
`milestones jsonb`, `linked_task_ids[]`, `linked_habit_ids[]`, `status`,
`completed_at`. **`core_values`** — `name`, `sort_order` (priority order).

### 1.3 Client-only state (no table, no sync)

| Store                      | Holds                                               | Research relevance                                                                                                       |
| -------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `eventsStore` (`DayEvent`) | `{date, title}` free text, AsyncStorage only        | The **only existing place for CONTEXT**. Not synced, no `kind`.                                                          |
| `ritualSkipStore`          | `{date: ['morning'\|'evening']}`, AsyncStorage only | The **missingness log** — distinguishes "deliberately skipped" from "never opened the app". Device-local, unrecoverable. |
| `settingsStore`            | reminders, feedback, custom taxonomies              | —                                                                                                                        |

### 1.4 Architecture the research layer must respect

`screens → features → hooks → stores → services → AsyncStorage + Supabase`.
Sync is an AsyncStorage-backed outbox (`services/syncQueue.ts`) drained by a 10s
tick with exponential backoff (`services/syncEngine.ts`), with LWW reconciliation
by `updated_at` (`utils/lww.ts`) for the entity tables.

`SyncEntity` today: `tasks | habits | routines | goals | values | cycle | morning | reflection | wellness | mood`.
`SyncOpKind`: `create | update | delete | restore | upsert` — `upsert` exists
precisely for the one-row-per-day entities.

RLS: every table is `auth.uid() = user_id`, applied uniformly. Nothing to change.

---

## 2. EXISTING USER FLOWS

### Morning flow — `MorningMindsetScreen` (modal, 4 steps)

1. **`checkin`** — `MoodSelector` 1–5 emoji + three `ScaleSelector` 1–10 rows
   (energy, sleep quality, excitement) + a free-text `morningNote`.
2. **`gratitude`** — fixed slots, empty strings filtered on save.
3. **`affirmations`** — browse a pool (`customs + favorites + valueAffirmations`),
   heart to favourite, add custom. Favourites/customs write to `profiles`.
4. **`intention`** — free text + word chips, plus `todayFocus`.

Saves via `morningStore.saveToday()` → `morningService.upsert()` on
`(user_id, date)`.

> **Every value from step 1 is lost.** See §3.1.

`features/reflection/MorningReviewCard.tsx` renders the saved entry read-only on
the dashboard. `features/today/MorningRitualCard.tsx` is the entry point.

### Evening flow — `ReflectionScreen` (modal, 4 steps)

1. **`checkin`** — mood 1–5 + energy 1–10.
2. **`review`** — `intentionLived` (yes/partly/no), `wentWell`, `challenged`.
3. **`gratitude`** — evening gratitude list + `learned`.
4. **`tomorrow`** — `tomorrowNotes`, `note`.

Saves via `reflectionStore.saveToday()` → `reflectionService.upsert()`.

> Mood, energy, gratitude and tomorrowNotes are all lost. See §3.1.

### Mood flow — `QuickMoodScreen` / `InlineMoodRow`

Append-only, several per day. Mood 1–5, emotions with 1–5 intensities, energy
1–10, stress 1–10, note, cause. Correctly carries a local `date` **and** a
`logged_at` instant.

### Wellness flow

**Does not exist at runtime.** `WellnessScreen` (5× 1–10 dimensions, one row/day,
overwrite-on-resave) is retired; `QuickLog` is orphaned.

### Habit flow

`toggleToday(id)` → `toggleDate(id, todayISO())` → appends/removes a date in
`completed_dates`. `logSkip(id, date, keepStreak, note)` writes a `HabitSkip` and
clears any completion for that date (done and skipped are mutually exclusive).
`toggleDate` accepts **any** date — retro-logging is fully supported and
**leaves no trace**.

### Routine flow

`RoutinePlayerScreen` → `toggleStep()`; the first completion of the day stamps
`startedAt`. When every step is handled, the day is appended to `completed_dates`.
`skipRoutine()` appends to `skipped_dates`. On the next `load()`, `withDailyReset`
**wipes** `completedStepIds`, `skippedStepIds` and `startedAt`.

### Task flow

Create / complete / skip per occurrence; `completed_at` is stamped on completion;
recurring series write `completion_log` entries. `buildDayData` counts a task on
`toISODate(new Date(t.completedAt))` — correct local-day conversion.

---

## 3. DATA CONFLATION

### 3.1 🔴 CRITICAL — the morning/evening state fields are silently destroyed

`MorningEntry` (`types/index.ts:340`) declares `mood`, `energy`, `sleepQuality`,
`excitement`, `morningNote`, `todayFocus`. `MorningMindsetScreen` collects them.
`morningStore.saveToday` puts them in local state and the AsyncStorage cache.

But `morning_entries` **has no such columns**, `morningService.upsert` does not
send them, and `mapMorning` does not read them. And `saveToday` does this:

```ts
const saved = await morningService.upsert(entry);
set({ entries: [saved, ...] });   // ← `saved` is the stripped server row
persist(get().entries);            // ← the stripped row overwrites the cache
```

So when Supabase is configured, **every morning save overwrites the local entry
with a server round-trip that has already dropped those six fields**, and then
persists that loss to disk. The same pattern applies verbatim to
`reflectionStore.saveToday` for `mood`, `energy`, `gratitude[]`, `tomorrowNotes`.

This is not merely "the fields don't sync" — the local copy is destroyed too.
The morning/evening state history the baseline most needs is the history that is
currently being erased on every save.

Nothing else can be trusted until this is fixed. It is Phase 0.

### 3.2 Four tables, four different constructs — mostly _not_ conflated

Contrary to the initial suspicion, the four tables are conceptually distinct and
should **stay separate**:

| Table               | Construct                                               | Grain |
| ------------------- | ------------------------------------------------------- | ----- |
| `mood_check_ins`    | STATE, momentary, repeated                              | event |
| `wellness_checkins` | STATE, whole-day, single                                | day   |
| `morning_entries`   | PRACTICE (gratitude, affirmations) + INTENTION          | day   |
| `reflections`       | REFLECTION (qualitative) + one intention-alignment item | day   |

The genuine conflations are **within** rows, not between tables:

- **`morning_entries` mixes PRACTICE + INTENTION + (intended) STATE.** Correct
  fix: keep practice + intention here, move state out.
- **`reflections` mixes REFLECTION + INTENTION-outcome + (intended) STATE.** Same.
- **`wellness_checkins` mixes an unattributed whole-day STATE** with no time slot,
  so a value entered at 07:00 and one at 22:00 are indistinguishable — and
  re-saving overwrites, so the "day's" value is whatever was entered last.

### 3.3 Scale conflation

Mood exists on **two incompatible scales**: 1–5 (`mood_check_ins.mood`,
`MorningEntry.mood`, `Reflection.mood`) and 1–10 (`wellness_checkins.mood`).
`features/today/QuickLog.tsx` bridged them by writing `face * 2` → values of
only {2,4,6,8,10} into the 1–10 column, and `moodFace = Math.ceil(mood/2)` back.
Any historical `wellness_checkins` row written by QuickLog therefore holds a
**quantised, inflated** mood on a scale that implies precision it doesn't have.

### 3.4 Fabricated precision in historical `wellness_checkins`

`QuickLog.wellness()` filled unmeasured dimensions with literal defaults —
`focus: 6`, `stress: 4`, `sleepQuality: 6` — and wrote them as NOT NULL values.
Because the columns are NOT NULL there is **no way to distinguish an imputed 6
from a reported 6**. Any historical wellness series must be treated as
provenance-unknown until the actual row distribution is inspected (an excess of
exactly 6 / exactly 4 is the tell).

### 3.5 `affirmations_used` does not measure affirmation use

`MorningMindsetScreen.complete()`:

```ts
affirmationsUsed: favorites.length > 0 ? favorites
                : valueAffs.length > 0 ? valueAffs
                : DEFAULT_AFFIRMATIONS,
```

It records the **pool**, not what was read — and never empty. So
`buildDayData.hasAffirmation` is effectively "the user has favourites", constant
across all days, and `affirmationAnalytics` is built on it. **Unusable as a
practice variable without a UI change.** Gratitude, by contrast, is sound
(`gratitudeCount > 0` reflects actual typing).

### 3.6 A composite score already exists

`lifeAlignmentScore()` returns an `overall` 0–100 averaging values alignment,
habit consistency, task completion, mood _stability_, gratitude consistency and
intention alignment. It is a product feature on a retired screen. It must not
enter the research dataset as an outcome — it is a weighted opinion, not a
measurement, and it mixes state with behaviour with practice.

### 3.7 Day-boundary bug still live in mood analytics

`hooks/useMoodAnalytics.ts:32` groups by `c.timestamp.slice(0, 10)` — the **UTC**
day — while `moodCheckInStore.selectTodayMoodCheckIns` correctly uses `c.date`.
This is exactly the bug `docs/AUDIT.md` C2 fixed at the store level, still
present in the analytics hook. Evening check-ins are filed a day late in every
`useMoodAnalytics` output.

### 3.8 No `updated_at` on any of the four day-scoped tables

`wellness_checkins`, `morning_entries`, `reflections`, `mood_check_ins` have
`created_at` only, and are not in the `touch_updated_at` trigger list. Therefore:

- They cannot participate in `mergeByUpdatedAt` LWW.
- `morningStore` / `reflectionStore` fall back to `mergeByDate`;
  `wellnessStore.load()` **replaces local with remote outright** — a stale server
  copy silently beats a fresh local edit.
- `created_at` is client-supplied and pinned to the _first_ save of the day, so
  there is no record of when a row was last written.

---

## 4. PROPOSED RESEARCH MODEL

### 4.1 Existing data → REUSED AS-IS (no schema change)

| Source                                                 | Research role                                                                            | Classification                                          |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `habits.completed_dates` + `skips` + cadence fields    | habit planned / completed / skipped / missed / streak / consistency                      | BEHAVIOUR                                               |
| `routines.completed_dates` / `skipped_dates` / `days`  | routine completed / skipped / scheduled                                                  | BEHAVIOUR                                               |
| `tasks` (`due_date`, `completed_at`, `completion_log`) | tasks planned / completed / overdue / completion timing / workload / category / priority | BEHAVIOUR                                               |
| `goals`, `core_values`                                 | goal + value structure                                                                   | CONTEXT (slow-moving)                                   |
| `morning_entries.gratitude_list`                       | gratitude practice + count                                                               | PRACTICE                                                |
| `morning_entries.daily_intention`                      | intention present + text                                                                 | INTENTION                                               |
| `reflections.went_well/challenged/learned/note`        | qualitative                                                                              | REFLECTION                                              |
| `reflections.intention_lived`                          | intention–behaviour alignment                                                            | OUTCOME (self-report)                                   |
| `mood_check_ins`                                       | momentary mood/energy/stress, emotions, causes                                           | STATE (event grain)                                     |
| `wellness_checkins`                                    | **frozen historical** daily state                                                        | STATE, `source = 'legacy_wellness'`, provenance-flagged |

`isPeriodComplete()` (`utils/streak.ts`) and the cadence fields together already
answer "was this habit scheduled on date D?" — the derivation for habit
completion rate exists and does **not** need a new habit event table for baseline.

### 4.2 Existing data → SMALL, ADDITIVE MODIFICATION

| Change                                                                                                                     | Why                                                                                             | Size                        |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------- |
| **Stop the field wipe** in `morningStore` / `reflectionStore` (`{...entry, ...saved}` keeping `saved.id`)                  | §3.1 — active data destruction                                                                  | ~4 lines + tests            |
| `updated_at` + trigger on the four day tables, backfilled from `created_at`                                                | enables LWW; ends the wellness stale-overwrite                                                  | 1 migration, additive       |
| `recorded_at timestamptz` + `timezone text` on `morning_entries`, `reflections`                                            | separates _when it happened_ from _when it was entered_                                         | 1 migration, additive       |
| Log the affirmations **actually marked as read** in the morning UI                                                         | §3.5 — makes the practice variable real                                                         | UI + existing column        |
| `routines.step_history jsonb` = `{ "2026-08-26": {completed:[…],skipped:[…],startedAt} }`, written before `withDailyReset` | **partial routine completion is currently unrecoverable**; explicitly on the research wish list | 1 migration + 1 store write |
| Promote `ritualSkipStore` to a synced entity                                                                               | separates _skipped_ from _missing_ — essential for missingness handling                         | new small entity            |
| Add `kind` to `DayEvent` + a table + sync                                                                                  | CONTEXT (illness, travel, deadline, social, conflict, holiday, positive)                        | 1 migration                 |

**Deliberately NOT proposed now:** a habit-event / completion-log table. The
cadence + `completed_dates` + `skips` triple already yields planned, completed,
skipped, missed, streak and consistency at day grain. What it _cannot_ give is
time-of-day and retro-log detection. That matters for lagged within-day analysis,
not for a 14–30 day descriptive baseline. Defer to Phase 7, when there is data
to justify the migration cost.

### 4.3 NEW research data — exactly one new state entity

**`daily_state_checkins`** — one row per `(user_id, event_date, slot)` where
`slot ∈ ('morning','evening')`.

All measure columns are **nullable `smallint` 1–10**. Null means _not answered_.
Never defaulted. Never composited.

```
morning slot:  mood, energy, stress, anxiety, motivation,
               sleep_quality, restedness, connection
evening slot:  mood, energy, stress, anxiety, loneliness,
               life_satisfaction, self_efficacy, self_trust,
               agency, meaning, connection
provenance:    event_date (local day) · recorded_at (instant) · timezone
               · source ('manual'|'migrated_local'|'legacy_wellness'|'import')
               · created_at · updated_at
```

**Why a new table rather than extending `wellness_checkins`:** that table is
`unique(user_id, date)` with five **NOT NULL** measure columns. Holding two
observations per day would require changing its unique key; holding a
partially-answered check-in would require dropping NOT NULL — both destructive
migrations on the only historical state series in the database, and the NOT NULL
constraint is precisely what created the fabricated-precision problem in §3.4.
Freeze it, read it, don't touch it.

**Why one table with a `slot` discriminator rather than `morning_state` +
`evening_state`:** identical shape, identical lifecycle, one store, one service,
one sync handler, one set of tests. The analytical layer pivots on `slot`
trivially. Two tables would double the sync/store/test surface for no gain.

**Why not extend `morning_entries` / `reflections` with state columns:** that is
exactly the STATE/PRACTICE/REFLECTION conflation the research principle
forbids. Keeping state in its own table means the analytical view can join on
`(user_id, date)` and still answer "was gratitude practised on a day when no
state was recorded?".

### 4.4 Data classification — documentation, not abstraction

A `docs/research-variables.md` table: `variable | class | scale | source table |
derivation | grain | provenance`, where `class ∈ {state, behaviour, practice,
intention, reflection, context, outcome, derived_metric}`. No DB abstraction, no
runtime cost, and it is the artifact Python reads to know what each column means.

### 4.5 Constructs that cannot currently be derived

`exercise`, `meditation`, `breathwork`, `social_activity` appear in the target
dataset but have **no first-class representation**. They exist only as
user-named habits, routine steps or tasks.

Cheapest honest solution, no schema change: `src/constants/researchTags.ts`
mapping habit/routine ids → research construct, plus a matching column in the
export. Explicit, auditable, and revisable without a migration. A
`habits.research_tag` column can follow later if the mapping stabilises.

---

## 5. MIGRATION PLAN — the minimum

All additive. **No drops. No column removals. No data rewrites.**

| #      | Migration              | Contents                                                                                                                                                                                                   |
| ------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0037` | `daily_state_checkins` | table + `unique(user_id, event_date, slot)` + `(user_id, event_date)` index + RLS owner policy + `set_updated_at` trigger                                                                                  |
| `0038` | day-table integrity    | `add column if not exists updated_at timestamptz` on `wellness_checkins`, `morning_entries`, `reflections`, `mood_check_ins`; backfill `= created_at`; add all four to the `touch_updated_at` trigger loop |
| `0039` | provenance             | `recorded_at timestamptz`, `timezone text` on `morning_entries` + `reflections`                                                                                                                            |
| `0040` | context + missingness  | `day_context` (date, kind, note) and `ritual_skips` (date, ritual) + RLS                                                                                                                                   |

**Local (client-side) migration, one-time, on store load:** read any cached
`MorningEntry.{mood,energy,sleepQuality,excitement}` and
`Reflection.{mood,energy}` that survived on this device and write them into
`daily_state_checkins` with `source = 'migrated_local'`. Whatever is still in
AsyncStorage is the only surviving copy of that history — it must be rescued
_before_ the store code changes.

**Before running anything:** inspect the live Supabase project to establish what
history actually exists — row counts and date ranges per table, and the value
distribution of `wellness_checkins.focus` / `stress` / `sleep_quality` to
quantify §3.4. This has not been done (it needs a live query against your data)
and it should gate the migration.

---

## 6. UX PLAN

Non-negotiables: nothing pre-filled with a number; an untouched scale stays
**null**; every item skippable; a skipped ritual is **recorded as a skip**, never
as a blank.

### Morning — target 60–120s, adds ~45s to today's flow

`MorningMindsetScreen` step 1 (`checkin`) is replaced by a **single scrollable
card of eight compact 1–10 rows** using the existing `ScaleSelector` — mood,
energy, stress, anxiety, motivation, sleep quality, restedness, connection.
One thumb-scroll, no per-item screen, no paging. Rows 2–4 (gratitude,
affirmations, intention) are untouched, except that affirmations gain a tap to
mark the ones actually read, so `affirmations_used` becomes real (§3.5).

The existing `excitement` and `morningNote` fields keep working — `excitement`
becomes `motivation`'s neighbour or is retired to documentation, and
`morningNote` stays as qualitative morning reflection ("What is weighing on me?
What do I need today?").

### Evening — target 2–3 min

`ReflectionScreen` step 1 (`checkin`) becomes the eleven evening variables in
**two labelled groups** on one card:

- _Right now_: mood, energy, stress, anxiety
- _About today_: loneliness, life satisfaction, self-efficacy, self-trust,
  agency, meaning, connection

Steps 2–4 (review / gratitude & growth / tomorrow) are unchanged. The qualitative
prompts already map cleanly onto the requested reflection concepts —
`went_well` → what went well, `challenged` → what was challenging, `learned` →
what I learned, `note` → free. `what_affected_my_mood`, `what_i_am_proud_of` and
`what_i_want_to_change` are **not** worth new columns during baseline; `note`
absorbs them and the prompt can rotate.

### Neither flow gains a score, a streak on state, or any feedback on the numbers.

---

## 7. ANALYTICAL DATASET

Implemented **once**, as a pure function — `src/utils/research/dataset.ts`,
`buildResearchDataset(input, range): DailyObservation[]` — in the same style as
the existing `buildDayData`. Not a materialized view, not a `daily_logs` table:
the app is local-first and offline, so the dataset must be derivable on-device
from the stores, and the export is that same function's output serialised.

One row per local calendar date. Every column nullable. No composites.

```
date, timezone

-- STATE (from daily_state_checkins, pivoted on slot)
morning_mood, morning_energy, morning_stress, morning_anxiety,
morning_motivation, morning_sleep_quality, morning_restedness, morning_connection
evening_mood, evening_energy, evening_stress, evening_anxiety, evening_loneliness,
evening_life_satisfaction, evening_self_efficacy, evening_self_trust,
evening_agency, evening_meaning, evening_connection

-- STATE, event grain, summarised NOT merged (from mood_check_ins)
mood_checkin_count, mood_scale, mood_mean, mood_min, mood_max, mood_first_at, mood_last_at,
checkin_energy_mean, checkin_stress_mean

-- PRACTICE (from morning_entries)
gratitude_completed, gratitude_count, affirmations_completed, affirmations_count

-- INTENTION
intention_present, intention_text_length

-- REFLECTION
reflection_completed, intention_lived (yes/partly/no)

-- BEHAVIOUR (derived from habits / routines / tasks)
habits_scheduled, habits_completed, habits_skipped_excused, habits_skipped_owned,
habit_completion_rate
routines_scheduled, routines_completed, routines_skipped, routines_replaced,
routines_started, routine_start_drift_median, routine_completion_rate
tasks_due, tasks_completed, tasks_overdue, task_completion_rate,
tasks_completed_by_category, first_task_completed_at, last_task_completed_at

-- TAGGED CONSTRUCTS (via researchTags.ts)
exercise_completed, meditation_completed, breathwork_completed, social_activity

-- CONTEXT
context_kinds[], is_weekend, day_of_week, cycle_phase (when available)

-- MISSINGNESS / PROVENANCE
morning_ritual_skipped, evening_ritual_skipped,
morning_state_recorded_at, evening_state_recorded_at,
morning_state_source, evening_state_source,
state_coverage_morning (0–8 answered), state_coverage_evening (0–11 answered)
```

**No duplication:** every column is either read straight from a source table or
computed from one. Nothing is hand-entered twice. `wellness_checkins` history
enters the same shape with `*_source = 'legacy_wellness'` and its own caveat
column, so the pre-baseline series is usable but never silently mixed.

Export: CSV (one row per date, the above columns) and JSON, both via the existing
export plumbing — `services/historyExport.ts` already writes RFC-4180 CSV with a
web-download / native-share split, and `SettingsScreen` already exports a full
JSON bundle. Extend, don't rebuild.

---

## 8. BASELINE DASHBOARD

A dedicated route (**not** the Today dashboard). Read-only. No score, no advice,
no nudge, no "you should".

1. **Coverage first.** Days in baseline, days with a morning check-in, days with
   an evening check-in, per-variable answered-% and a missingness calendar. This
   is the most important panel during baseline: it tells you whether the dataset
   is worth analysing at all.
2. **Morning state** — eight small-multiple sparklines, raw daily points with
   7-day and 14-day rolling means overlaid. Each on its own axis, labelled with
   its question text. Never averaged together.
3. **Evening state** — same, eleven panels.
4. **Behaviour** — habit / routine / task completion rates, raw + rolling.
5. **Practices** — gratitude, affirmations, intention presence strips (binary
   per day), plus tagged constructs where `researchTags.ts` supports them.
6. **Variability** — per-variable mean, SD, min, max, IQR over the window. Plain
   descriptive statistics answering "what does my normal actually look like?".

Explicitly out of scope for the dashboard during baseline: correlations,
lagged plots, any statement about one variable affecting another. Those belong
in Python, after 14–30 days, and phrased as "associated with" / "preceded".

---

## 9. RISKS

**Active data loss (highest).** §3.1 — morning and evening state fields are being
destroyed on every save right now. Every day before the fix is a day of the
baseline's most valuable variables lost. This must ship first, alone.

**Retrospective logging is invisible.** `habitsStore.toggleDate` accepts any
date and records nothing about _when_ the tick happened. A week of habits logged
in one sitting on Sunday is indistinguishable from a week logged daily.
`daily_state_checkins.recorded_at` fixes this for state; for habits it remains a
known, documented limitation of the baseline until Phase 7.

**Fabricated precision.** §3.4/§3.5 — historical `wellness_checkins` may contain
imputed 6s and 4s, and `affirmations_used` is not a use record. Both must be
provenance-flagged in the export rather than quietly analysed.

**Scale incompatibility.** 1–5 vs 1–10 mood. Do **not** rescale one into the
other in the dataset. Export both, named distinctly, and let Python decide.

**Temporal leakage.** The evening slot measures the same day it summarises;
`evening_self_trust` is a _consequence_ of the day's behaviour, so regressing it
on same-day habit completion is near-tautological. The dataset must carry
`recorded_at` so leakage is detectable, and lagged analysis (X today → Y
tomorrow) must be the default framing.

**Missingness is not random.** A bad day is exactly the day the ritual gets
skipped, so blanks are informative. Syncing `ritual_skips` and exporting
`state_coverage_*` is what makes this analysable instead of a silent bias.

**Autocorrelation.** Consecutive days are not independent observations. Flagged
here so it is not forgotten at analysis time; nothing in the app needs to change.

**Sync.** The four day-tables have no `updated_at`, so LWW cannot apply and
`wellnessStore.load()` replaces local with remote outright. Any new research
entity must carry `updated_at` from day one and register in `SyncEntity` +
`HANDLERS` + `syncEngine` tests, or it will silently fail to sync exactly like
`mood` did before migration 0018.

**Backwards compatibility.** `unique(user_id, date)` upserts, retired-but-compiled
screens, and the `RETIRED_ENTITIES` sync mechanism all mean the codebase tolerates
removal but not renaming. All migrations here are additive; nothing existing is
dropped, renamed or rewritten.

**Analytics engine drift.** `utils/insights.ts` reads a table nothing writes.
Whatever is decided about `wellness_checkins`, `buildDayData` should not be the
research dataset — it embeds a composite score and product-facing assumptions.
Build `buildResearchDataset` alongside it, don't retrofit it.

---

## 10. IMPLEMENTATION PHASES

| Phase                          | Contents                                                                                                                                                                                                                                            | Gate                                                      |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **0 — Stop the bleeding**      | Fix the morning/reflection field wipe; fix `useMoodAnalytics` UTC day bug; rescue whatever `MorningEntry`/`Reflection` state survives in AsyncStorage on this device; decide and document the fate of `wellness_checkins` (freeze). Tests for each. | ship immediately, alone                                   |
| **1 — Research entity**        | Migration 0037; `DailyStateCheckIn` type + Zod schema + mapper + service + store + `SyncEntity` + `HANDLERS` + sync/store/date/mapper tests. **No UI.**                                                                                             | `npm run typecheck && lint && format:check && test` green |
| **2 — Ritual UX**              | Morning 8-variable card; evening 11-variable card; real affirmation logging; explicit skip recording.                                                                                                                                               | **← baseline starts here**                                |
| **3 — Provenance**             | Migrations 0038–0040; `recorded_at` / `timezone` wiring; `ritual_skips` + `day_context` sync.                                                                                                                                                       |                                                           |
| **4 — Dataset + export**       | `buildResearchDataset` pure function + tests; `researchTags.ts`; CSV + JSON export via existing plumbing.                                                                                                                                           |                                                           |
| **5 — Baseline dashboard**     | Read-only research route. Coverage, small multiples, rolling means, descriptive stats. No score.                                                                                                                                                    |                                                           |
| **6 — Analysis environment**   | `/data-science` (`notebooks/`, `scripts/`, `exports/`, `analysis/`) + first descriptive notebook. Python only; nothing added to the RN bundle.                                                                                                      |                                                           |
| **7 — After ≥14 days of data** | A routine `step_history` migration; habit completion events with timestamps; lagged and autocorrelation analysis.                                                                                                                                   | only if baseline shows they're needed                     |

Baseline measurement begins at the **end of Phase 2**. Phases 3–6 can proceed
during the 14–30 day baseline window without disturbing collection, because every
change in them is additive and read-side.

### Phase 6 — landed

The Python analysis environment, at `data-science/`. Nothing here is in the
React Native bundle; the app collects, this analyses, and nothing here writes
back.

| Piece                                                                                           | Files                                                   |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Loader — typed frames, schema-version check, caveats, multi-file stacking                       | `data-science/analysis/loader.py`                       |
| Descriptives — coverage, describe, rolling, day-of-week, lagged pairs                           | `data-science/analysis/describe.py`                     |
| First notebook — coverage → descriptives → small multiples → behaviour → weekday → lagged pairs | `data-science/notebooks/01_baseline_descriptives.ipynb` |
| Tests — 14, run against fixtures the TypeScript exporter actually produced                      | `data-science/tests/test_loader.py`                     |
| README, requirements, git-ignored `exports/`                                                    | `data-science/`                                         |

The loader exists because three things go wrong silently if a notebook just
calls `pd.read_csv`:

1. **A blank becomes a zero.** `fillna(0)` — the reflex — turns "didn't answer"
   into a reported 0, a real and very low value on a 1–10 scale.
2. **Booleans stop being booleans.** They export as 1/0 to keep the column
   numeric, and without an explicit dtype they end up as float64 and join means
   that should have been proportions.
3. **Two people get pooled.** `by_subject()` is the safe default; pooling can
   reverse the sign of a relationship.

`lagged_pairs` returns the aligned pairs rather than a coefficient, on purpose,
and drops any pair whose two days are not genuinely consecutive — a gap in the
diary would otherwise pair Monday with Thursday and call it "next day". There is
deliberately **no correlation helper**: on a fortnight of autocorrelated
self-report with heavy missingness, one would produce numbers that look like
findings.

Verified, not assumed: the fixtures were generated by running the real
TypeScript exporter, all 14 Python tests pass against them, and the notebook was
executed end to end with **zero errors**. One real bug surfaced doing so —
`lagged_pairs` crashed when `x == y` (the autocorrelation case, mood today vs
mood tomorrow), because selecting `[date, x, y]` duplicated a column and every
later lookup returned a DataFrame. Fixed and covered.

**Privacy.** `exports/` is git-ignored in two places, and the README says why:
the repo being private is not a data-protection strategy, and this directory
would hold two people's daily mood, anxiety, loneliness and sleep. Notebook
outputs embed whatever they were run against, so a committed `.ipynb` with
outputs is an export in disguise — the README gives the `nbconvert
--clear-output` command. The fixtures are synthetic and safe.

### Phase 5 — landed

The baseline dashboard. Read-only, reachable from Profile → **Baseline
dashboard**, deliberately not part of the Today loop.

| Change                                                                                              | Files                                                                          |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Descriptive statistics — `describe`, `rollingMean`, `coverage`, `longestGap`, `shareTrue`           | `src/utils/research/descriptives.ts`                                           |
| Coverage panel — per-stream answered/total, plus longest gap                                        | `src/features/research/CoveragePanel.tsx`                                      |
| Variable panel — raw series + 7d/14d rolling means, with mean/sd/median/range/IQR and a visible `n` | `src/features/research/VariablePanel.tsx`                                      |
| The screen: 8 morning + 11 evening + 3 behaviour + 5 practice panels, 14/30/90-day window           | `src/screens/ResearchScreen.tsx`                                               |
| Route + Profile entry point                                                                         | `src/navigation/types.ts`, `AppNavigator.tsx`, `src/screens/ProfileScreen.tsx` |
| Tests — 18 on the statistics                                                                        | `src/utils/research/descriptives.test.ts`                                      |

It reads from `useResearchDataset`, the same function the export serialises, so
the screen and the file can never disagree.

What it refuses to do, all from the brief:

- **No composite score.** A single number invites optimising the number, which
  changes the behaviour being measured before it has been described.
- **No correlations, no advice, no nudges.** Correlations on a fortnight of
  autocorrelated self-report look confident and mean very little, and a
  suggestion drawn from them would contaminate the baseline it came from.
- **Coverage first**, because nothing below it is safe to read without it.

Four statistical choices that are visible in the UI:

1. **Small multiples, never a combined chart.** These variables share a 1–10
   scale without measuring the same thing; one shared axis invites reading the
   gap between mood and loneliness as meaningful.
2. **The raw series is never hidden.** Rolling means sit _on top of_ the daily
   points, because a smoothed line alone hides how variable a fortnight was —
   which during baseline is most of the answer.
3. **A rolling mean is null until its window is genuinely full.** Averaging a
   partial window makes the start of a line noisier than the rest while looking
   equally confident. That is how a chart invents a trend.
4. **SD is the sample SD and is null at n=1** — one observation has unknown
   spread, not zero spread — and IQR is withheld below four observations.

Verified in the running app against 30 days of seeded state: coverage read
24/30 mornings (gap 3d) and 11/30 evenings (gap 5d) matching the seed exactly;
inverse variables (loneliness, stress, anxiety) rendered in the warning tone;
gaps broke the lines into points rather than interpolating; and Task completion
with `n=1/30` correctly showed `sd —` and `iqr —`.

### Baseline inspection — results (2026-08-26)

Run per-user. (The first attempt had no `user_id` filter and the Supabase SQL
editor runs as `postgres`, which bypasses RLS, so it aggregated two accounts
into one set of totals.)

**Two accounts exist in this project**, and the second one is the more active:

|                     | Account A                       | Account B                       |
| ------------------- | ------------------------------- | ------------------------------- |
| account created     | 2026-06-09                      | 2026-06-23                      |
| morning entries     | 15 days / 73-day span (**21%**) | 32 days / 58-day span (**55%**) |
| morning last done   | 3 days ago                      | **today**                       |
| evening reflections | **4 days, ever**                | **6 days, ever**                |
| evening last done   | **30 days ago**                 | **29 days ago**                 |
| mood check-ins      | 9 across 6 days                 | 12 across 10 days               |
| wellness check-ins  | 5 (4 of them imputed)           | 1                               |
| active habits       | 25                              | 5                               |
| tasks               | 174                             | 38                              |

`daily_state_checkins`, `ritual_skips` and `day_context` return no rows for
either account, so they do not appear above — the new instrument has not
collected anything yet.

**1. The evening ritual barely exists.** Four completions ever on one account,
six on the other, both abandoned about a month ago. This is the finding that
should change the design, because the evening slot carries loneliness, life
satisfaction, self-efficacy, self-trust, agency, meaning and connection — seven
of the eleven outcome-shaped variables. Phase 2 gave that ritual an
eleven-question card, the longest screen in the app, which is the opposite of
what its completion history can support. **Coverage beats completeness**: a
variable captured on 60% of days is worth more than one captured on 5%.

**2. Morning coverage is the realistic ceiling to design around** — 21% and 55%.
The morning ritual is alive on both accounts (one done today, one three days
ago), so it is the surface that can carry measurement.

**3. §3.4 confirmed, and the legacy series is unusable.** On
Account A, 4 of 5 wellness rows sit at the QuickLog default on `focus`,
`stress` _and_ `sleep_quality` simultaneously (80% each) — one-tap writes where
the dimensions were never answered. With n=5 the recommendation is **do not
analyse it**; the `legacy_wellness_*` columns exist for completeness only, and
the export caveat says so.

**4. Entry lag is 0 across all 47 morning entries**, as expected — the catch-up
window only just shipped.

**5. There are two subjects, not one.** Both accounts are research
participants. See "Two subjects" below.

### Two subjects, not N-of-1

Both accounts are research participants. The audit was written assuming N-of-1, and several of
its statistical notes need re-reading in that light.

What changed in the code:

- **`subject_id` is the first column of the dataset**, on every row, and is also
  in the JSON envelope. Two exports can now be concatenated into one dataframe
  without losing whose day is whose.
- **Two export caveats added.** The load-bearing one: pooling both people's
  daily rows into a single regression mixes within-person and between-person
  variation and can _reverse_ the sign of a relationship (Simpson's paradox).
  Analyse within-person first, compare afterwards, group by `subject_id`.

What did not change, and did not need to:

- **Each export contains one subject only.** RLS scopes every table by
  `user_id`, and the dataset is built client-side from the signed-in account's
  stores — so an export can only ever contain the exporter's own rows. Pooling
  requires each person to export their own file from their own device. That is
  the right default for two people sharing a project, and it means neither
  person's data leaves their control by accident.
- The SQL editor _does_ bypass RLS, which is how the cross-account totals were
  visible in the first inspection. That is a dashboard-owner capability, not an
  app one.

Design questions this opens, none urgent, none answered yet: whether any
between-person comparison is meaningful at n=2, and whether shared days (same
household, same events) violate the independence a pooled analysis would assume.
They almost certainly do.

### Evening ritual length — decided, unchanged

The evening ritual has 4 completions ever on one account and 6 on the other,
both stopped ~a month ago, and Phase 2 gave it an eleven-question card. That
mismatch was raised with options to shorten it. **Decision: keep all eleven
questions unchanged**; the adherence problem is being treated as behavioural
rather than as a design fault. Recorded so the reasoning is not re-litigated,
and so that if evening coverage stays near zero after a couple of weeks of
baseline, the trade-off is already documented.

### Phase 4 — landed

The dataset builder and export. This is the piece that turns everything above
into something Python can read.

| Change                                                                                                                                | Files                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `buildResearchDataset()` — one row per local day, 72 columns, pure                                                                    | `src/utils/research/dataset.ts`                                               |
| `toResearchCSV()` — wide CSV, nulls as empty fields, booleans as 1/0                                                                  | same                                                                          |
| `researchTags.ts` — maps your habit and routine-step names onto `exercise` / `meditation` / `breathwork` / `social`, no schema change | `src/constants/researchTags.ts`                                               |
| CSV + JSON export, the JSON carrying a schema version, the column list and the caveats                                                | `src/services/researchExport.ts`                                              |
| `useResearchDataset()` — gathers the slices, memoised, re-derives on day rollover                                                     | `src/hooks/useResearchDataset.ts`                                             |
| Two export rows in Settings → Data                                                                                                    | `src/screens/SettingsScreen.tsx`                                              |
| `DayContextPicker` in the evening ritual's final step, writing immediately                                                            | `src/features/state/DayContextPicker.tsx`, `src/screens/ReflectionScreen.tsx` |
| Single-statement baseline inspection query                                                                                            | `supabase/queries/baseline_inspection.sql`                                    |
| Tests — 26 covering shape, non-imputation, slot pivoting, missingness, lag, tagging, CSV escaping                                     | `src/utils/research/dataset.test.ts`                                          |

Implemented **once**, as a pure function — not a `daily_logs` table and not a
SQL view. The app is local-first and must work offline, so the dataset has to be
derivable on-device; the export is that same function's output serialised, which
means the file and any in-app view can never disagree.

The three rules that hold throughout:

1. **Nothing is imputed.** `habit_completion_rate` is `null` on a day with no
   scheduled habits, because "no habits due" is not "0% done" — a zero there
   would drag every average down with days that had nothing to do.
2. **Nothing is composited.** No score, no index, no cross-construct average.
3. **Provenance travels with the data.** Coverage counts, `recorded_at`,
   `source` and `*_entry_lag_days` are columns, and the JSON export carries the
   caveat list so a notebook opened in six months still knows what a blank means.

`legacy_wellness_*` is quarantined in its own columns rather than merged into
the state columns, since some of those values are imputed defaults that cannot
be told apart from reported ones at row level (§3.4).

**A bug found by running it, not by testing it:** `selectContextFor` returned a
fresh array from `filter` on every render, and Zustand v5 compares selector
output by reference — an infinite render loop that crashed the evening ritual to
the error boundary. Fixed with the same per-key reference cache
`wellnessStore.selectRecentCheckIns` already uses.

Verified in the running app: the evening ritual renders and multi-selects
context (two rows persisted for one day), and the CSV export produced 42 KB /
366 lines / 72 fields with correct nulls, rates, tagged constructs and
`travel;illness` in `context_kinds`.

Verified: `tsc` clean · `eslint` clean · `prettier` clean · **51 suites / 528
tests pass** (up from 50 / 502).

### Phase 3 — landed

Provenance on the older day tables, and the two client-only slices brought into
the sync layer. Migrations 0038–0040 are applied to the live project (verified:
every new column and both new tables resolve).

| Change                                                                                                                          | Files                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `updated_at` + trigger on `wellness_checkins`, `morning_entries`, `reflections`, `mood_check_ins`, backfilled from `created_at` | `supabase/migrations/0038_day_table_updated_at.sql`                                                         |
| `recorded_at` + `timezone` on the two ritual tables                                                                             | `supabase/migrations/0039_ritual_provenance.sql`                                                            |
| `ritual_skips` and `day_context` tables + RLS                                                                                   | `supabase/migrations/0040_ritual_skips_and_day_context.sql`                                                 |
| Morning/reflection saves stamp `recordedAt`, `timezone`, `updatedAt`; services send them                                        | `src/store/morningStore.ts`, `reflectionStore.ts`, `src/services/morningService.ts`, `reflectionService.ts` |
| Those two stores switch from remote-wins `mergeByDate` to `mergeByNaturalKey` LWW                                               | same                                                                                                        |
| `localTimezone()` extracted to `utils/date.ts`, shared by all three ritual stores                                               | `src/utils/date.ts`                                                                                         |
| `ritualSkipStore` syncs — upsert on skip, natural-key delete on unskip, union merge on load                                     | `src/store/ritualSkipStore.ts`, `src/services/ritualSkipService.ts`                                         |
| `dayContextStore` — new synced entity with a `kind` enum, replacing the unsynced `eventsStore`                                  | `src/store/dayContextStore.ts`, `src/services/dayContextService.ts`                                         |
| One-time local import of any cached `DayEvent` into day context as `kind: 'other'`                                              | `src/store/dayContextStore.ts`                                                                              |
| `EntityHandlers.remove` now receives the payload, so a natural-key delete is expressible                                        | `src/services/syncEngine.ts`                                                                                |
| Tests — provenance, LWW both directions, client-only-field preservation, skip sync, natural-key delete routing                  | `src/store/provenance.test.ts`, `src/services/syncEngine.test.ts`                                           |

Three things worth recording:

1. **The `updated_at` backfill is a lower bound, not a measurement.** Rows
   predating 0038 take their `created_at`, which for a day re-saved several
   times claims the first save. The column comment says so; nothing beyond that
   is invented.
2. **`recorded_at` backfills honestly.** For rows written before the catch-up
   window existed, entry was same-day by construction, so `created_at` is
   accurate rather than merely convenient. `timezone` is left NULL for old rows —
   a guessed zone reads as a measurement and is worse than a missing one.
3. **`ritual_skips` deletes by natural key.** The client may never have seen the
   server's row id, so the queue op carries `(date, ritual)` and the handler
   reads the key off the payload. `day_context` is id-keyed and ordinary, and is
   deliberately _not_ one-row-per-day: ill _and_ travelling is two facts.

`eventsStore` and the retired `DailyOverviewScreen` are untouched, per the
no-delete policy — the import reads their cache without disturbing them.

Verified: `tsc` clean · `eslint` clean · `prettier` clean · **50 suites / 502
tests pass** (up from 49 / 490).

### Ritual recoverability — landed

Phase 2 made the rituals collect state but did not change how you get _into_
them, and an audit of the entry points found the instrument was losing days it
did not need to lose.

**What was wrong**

- `AlertBar` ran the overdue-task alert and the ritual prompt through one
  if/else chain, so a single overdue task hid "Start your morning" — and since
  the task dismissal resets daily, a long-overdue task suppressed it every day.
- A tapped Skip removed the prompt outright. `ritualSkipStore.unskip()` existed
  and was tested, but **nothing in the UI ever called it**, so a mistap cost the
  whole day's state with no recovery.
- The evening prompt only appeared from 18:00, and after midnight the day was
  unreachable.
- `MorningRitualCard` and `EveningReflectionCard` are exported but rendered
  nowhere — orphaned, like `QuickLog`. `AlertBar` is the live entry point.
- The command palette has ungated entries for both rituals, but it is web-only
  (⌘K, or a desktop sidebar button) — no escape hatch on a phone.

**What changed**

| Change                                                                                                                      | Files                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Task and ritual alerts render as independent slots; neither can mask the other                                              | `src/features/today/AlertBar.tsx`                                                         |
| A skipped ritual leaves a quiet "changed your mind?" row with a "Do it" that unskips and opens                              | `src/features/today/AlertBar.tsx`                                                         |
| Catch-up window: `CATCH_UP_DAYS = 2`, plus `buildRitualHistory` / `ritualStreak` / `ritualCoverage`                         | `src/utils/ritualHistory.ts`                                                              |
| Both rituals accept an optional `date` route param, validated against the window (an out-of-range date falls back to today) | `src/screens/MorningMindsetScreen.tsx`, `ReflectionScreen.tsx`, `src/navigation/types.ts` |
| `saveToday(input, date?)` on the morning and reflection stores; `selectMorningFor` / `selectReflectionFor`                  | `src/store/morningStore.ts`, `reflectionStore.ts`                                         |
| Check-in history card in History: 14 days × 2 rituals, open days tappable to catch up                                       | `src/features/state/RitualHistoryCard.tsx`, `src/screens/HistoryScreen.tsx`               |
| Tests — window arithmetic, four statuses, streak, coverage, alert composition                                               | `src/utils/ritualHistory.test.ts`, `src/features/today/AlertBar.test.tsx`                 |

**On the streak.** It was asked for, and it is a nudge mechanic, which the
baseline brief otherwise rules out. It is built as _coverage_ — the figure this
phase of the research actually needs — and deliberately defanged: no
celebration, no warning before it lapses, no target. Two rules keep it
descriptive rather than motivational:

- **A still-open day never breaks it.** An unfinished today is not a zero.
- **A skip breaks it exactly like a miss.** The number counts observations
  recorded, not effort expended; an "excused skip" concept would make it a
  judgement about the person rather than a description of the dataset.

`skipped` and `missed` stay distinct everywhere, because missingness is not
random — the days a reflection gets skipped are disproportionately the hard
ones, and analysis has to be able to tell a decision from an absence.

**Catch-up is bounded at 2 days** on purpose: "how anxious did I feel on
Tuesday" answered on Friday is not the same measurement. The lag is recorded
either way — `event_date` and `recorded_at` are separate columns, so any
analysis can filter on how late an answer arrived.

Verified in the running app: a catch-up entry for the previous day stored
`eventDate 2026-08-25` with `recordedAt 2026-08-26T09:17` and
`timezone Africa/Johannesburg`; the history card moved from "1 in a row · 8%
logged" to "2 in a row · 15% logged"; Skip left a recovery row and "Do it"
restored the prompt.

Verified: `tsc` clean · `eslint` clean · `prettier` clean · **49 suites / 490
tests pass** (up from 47 / 468).

### Phase 2 — landed

The two live rituals now collect state. **This is the phase that starts
baseline**: from here on, every completed morning and evening writes a
`daily_state_checkins` row.

| Change                                                                                                                                         | Files                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `StateCheckInCard` — the shared questionnaire: one compact 1–10 row per question, nothing pre-selected, every row clearable back to unanswered | `src/features/state/StateCheckInCard.tsx`      |
| Morning step 1 replaced by the 8-variable card; the free-text prompt became "What's weighing on you? What do you need today?"                  | `src/screens/MorningMindsetScreen.tsx`         |
| Evening step 1 replaced by the 11-variable card, split into _Right now_ and _About today_                                                      | `src/screens/ReflectionScreen.tsx`             |
| `affirmations_used` now records what was **marked as read**, not the pool on offer (§3.5)                                                      | `src/screens/MorningMindsetScreen.tsx`         |
| Legacy `MorningEntry` state fields deprecated and carried forward on save, so a re-save from the new ritual cannot blank a historical morning  | `src/store/morningStore.ts`                    |
| Tests — render, tap, clear, per-slot coverage counting                                                                                         | `src/features/state/StateCheckInCard.test.tsx` |

Measurement rules enforced in the UI, not just the store:

- **Nothing is pre-selected.** An untouched scale renders empty and stays null.
  There is no `?? 5` anywhere in either screen's seeding.
- **Every row is clearable** back to unanswered, not merely to another number.
- **An all-blank slot writes no row at all** — the ritual can be completed
  without answering anything, and that is recorded as absence, not as data.

Verified in the running app (web, demo mode): both cards render all questions,
tapping sets a value, Clear returns a row to "Not answered", the coverage
counter tracks correctly, and completing the morning enqueues **two** sync ops —
the morning entry and the state check-in — confirming the new entity is wired
into the outbox.

### Phase 1 — landed

`daily_state_checkins` exists end to end. **Nothing renders it yet** — that is
Phase 2, and until then no state is being collected.

| Piece                                                                                                                          | Files                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Migration — table, `unique(user_id, event_date, slot)`, indexes, `updated_at` trigger, RLS owner policy                        | `supabase/migrations/0037_daily_state_checkins.sql`                                                                                      |
| Domain types — `DailyStateCheckIn`, `StateSlot`, `StateSource`, `StateMeasure`; DB row + `Database` entry                      | `src/types/index.ts`, `src/types/database.ts`                                                                                            |
| Variable dictionary — the 8 morning and 11 evening questions, with the exact wording as each variable's operational definition | `src/constants/dailyState.ts`                                                                                                            |
| Zod — `stateScaleSchema` (1–10 **nullable**), `dailyStateSchema`                                                               | `src/utils/validation.ts`                                                                                                                |
| Mapper — null preserved, never coalesced                                                                                       | `src/services/mappers.ts`                                                                                                                |
| Service — upsert on `(user_id, event_date, slot)`, client id withheld                                                          | `src/services/dailyStateService.ts`                                                                                                      |
| Store — local-first save/load, `answeredCount`, slot selectors                                                                 | `src/store/dailyStateStore.ts`                                                                                                           |
| `mergeByNaturalKey` — LWW joined on a natural key rather than an id                                                            | `src/utils/lww.ts`                                                                                                                       |
| Sync — `'dailyState'` in `SyncEntity` + an upsert handler                                                                      | `src/services/syncQueue.ts`, `src/services/syncEngine.ts`                                                                                |
| Wiring — storage key, realtime channel, eager load wave, JSON export/import bundle                                             | `src/services/storage.ts`, `realtimeSync.ts`, `dataLoad.ts`, `src/screens/SettingsScreen.tsx`                                            |
| Tests — 26 new across store, mapper, merge policy and sync routing                                                             | `src/store/dailyStateStore.test.ts`, `src/services/dailyStateMapper.test.ts`, `src/utils/lww.test.ts`, `src/services/syncEngine.test.ts` |

Three decisions worth recording, because they are the ones that protect the
data rather than merely move it:

1. **Nothing is ever defaulted.** Every measure is `number | null` in the type,
   nullable in the column, and null in the mapper when absent. An input that
   omits a key _clears_ it rather than inheriting the previous answer — skipping
   a question on a re-save means "no answer", not "same as before".
2. **`mergeByNaturalKey`, not `mergeByUpdatedAt`.** Because the service upserts
   on `(user, date, slot)` without sending the client id, an unsynced local row
   and its server counterpart carry different ids. An id-keyed merge would have
   shown the same morning twice.
3. **No cross-slot column constraint.** Which question is asked in which ritual
   is a UX decision that will be tuned during baseline; encoding it in the
   schema would make every tweak a migration.

Verified: `tsc --noEmit` clean · `eslint .` clean · `prettier --check .` clean ·
**46 suites / 460 tests pass** (up from 44 / 434).

Migration 0037 is **applied to the live project** (verified: the table and its
full column set resolve, and `supabase db push --dry-run` reports the remote up
to date). The pre-migration inspection in §5 — row counts, date ranges, and the
`wellness_checkins` value distribution that would quantify §3.4 — has **not**
been run; it needs an authenticated session, so it belongs in the Supabase SQL
editor rather than in the app.

### Phase 0 — landed

| Change                                                                                                           | Files                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `mergeRemoteRow(local, remote)` — remote wins per key it carries; keys the server has no column for survive      | `src/utils/lww.ts`                                                                                       |
| `mergeByDate` now overlays instead of replacing, closing the same wipe on the `load()` path                      | `src/utils/lww.ts`                                                                                       |
| `saveToday` overlays the server response instead of assigning it                                                 | `src/store/morningStore.ts`, `src/store/reflectionStore.ts`                                              |
| Mood analytics group by the stored local `date`; weekly/monthly windows compare local days against local cutoffs | `src/hooks/useMoodAnalytics.ts`                                                                          |
| Regression cover: overlay semantics, save round-trip, load reconciliation, day attribution                       | `src/utils/lww.test.ts`, `src/store/dayEntryPreservation.test.ts`, `src/hooks/useMoodAnalytics.test.tsx` |

Not done in Phase 0, and deliberately: the local rescue of surviving
`MorningEntry` / `Reflection` state into a research table. There is nowhere to
put it until `daily_state_checkins` exists (Phase 1). Stopping the destruction is
what was urgent; whatever is in the cache now stays there.

Verified: `tsc --noEmit` clean · `eslint .` clean · `prettier --check .` clean ·
**44 suites / 434 tests pass** (up from 41 / 421).

> **Environment note.** This checkout lives under
> `~/Documents/Documents - <name>’s MacBook Pro (2)/…` — an iCloud
> Desktop-&-Documents merge artifact. `jest-expo`'s native-module mock lookup
> walks up from a stack-frame path and cannot resolve one containing that
> directory's spaces and curly apostrophe, so **every suite that imports an
> `expo-*` module fails at import time on this path**, and cold runs take ~370s
> instead of ~13s. This is not a code problem and CI is unaffected. The 434-test
> figure above was verified from a copy at `/private/tmp/lifeos-jest`. Moving the
> repo to a path without spaces or apostrophes fixes both.

---

## Appendix — file reference

| Concern                   | Files                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| Field-wipe bug            | `src/store/morningStore.ts:88-101`, `src/store/reflectionStore.ts:84-97`                                 |
| Missing columns           | `src/services/morningService.ts`, `src/services/reflectionService.ts`, `src/services/mappers.ts:283-308` |
| Retired routes            | `src/navigation/types.ts:78-92`, `src/navigation/AppNavigator.tsx:60-75`                                 |
| Orphaned wellness writers | `src/screens/WellnessScreen.tsx`, `src/features/today/QuickLog.tsx`                                      |
| UTC day bug               | `src/hooks/useMoodAnalytics.ts:32`                                                                       |
| Routine daily reset       | `src/store/routinesStore.ts:78-88`                                                                       |
| Habit derivation          | `src/utils/streak.ts` (`isPeriodComplete`), `src/store/habitsStore.ts:216-260`                           |
| Existing daily matrix     | `src/utils/insights.ts:73` (`buildDayData`)                                                              |
| Composite score           | `src/utils/insights.ts:476` (`lifeAlignmentScore`)                                                       |
| Export plumbing           | `src/services/historyExport.ts`, `src/screens/SettingsScreen.tsx:70-110`                                 |
| Context / missingness     | `src/store/eventsStore.ts`, `src/store/ritualSkipStore.ts`                                               |

---

## Addendum (2026-09-02) — the legacy wellness series left the export

The Wellness module was removed from the app, and with it the five
`legacy_wellness_*` columns that carried the retired `wellness_checkins` series
into the research export.

**The table and its rows are untouched.** Nothing was dropped in Supabase; the
app simply no longer reads them, so the exporter can no longer carry them and
the columns would have been null on every row.

That is a smaller loss than it sounds, and §3.4 is why: a substantial share of
those values are imputed defaults that cannot be told apart from reported ones
at the row level, which is exactly why they were quarantined in their own
provenance-flagged columns rather than mixed into the state series. A column
that is always null is worse than absent — it invites a reader to conclude the
measure was missing rather than un-exported.

If those rows are ever wanted for analysis, they are still reachable directly:

```sql
select user_id, date, mood, energy, focus, stress, sleep_quality, note
from wellness_checkins
order by user_id, date;
```

Treat anything that comes back as provenance-unknown, per §3.4. The live state
series (`daily_state_checkins`, `mood_check_ins`) is unaffected.
