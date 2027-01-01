# Analytics: a plan

How the app moves from "here is what you recorded" to "here is what you tend to
do", without becoming the thing the research brief was written to prevent.

It covers what the app is allowed to say about the dataset. The audit of the
dataset itself (August 2026) was retired once the instrument shipped; it is in
git history at `ed03860:docs/RESEARCH-AUDIT.md`.

> **Status (2026-09-21).** Three things this plan refers to no longer exist,
> and it is left as written rather than quietly edited:
>
> - `src/utils/insights.ts` and the old `WeeklyReviewScreen` (§4) are gone. The engine
>   described there was removed, not reformed; what ships is the gated findings
>   in `src/utils/analytics/`. The weekly review in the app today is the guided
>   one added in October (`8e6ef8d`), which shows no insights.
> - **Cycle phase** (§3's gate table, Phase D) cannot be computed. Cycle
>   tracking was removed with the other retired modules, nothing writes
>   `period_entries`, and the `cyclePhase` evidence gate has been deleted.
> - **Medication adherence** (Phase D) likewise: the feature was removed before
>   it ever shipped a table.
>
> `wellness_checkins` (§4) is also retired. Mood, energy and stress now come
> from `daily_state_checkins` and `mood_check_ins`.

---

## 1. Three surfaces, three jobs

Today History and Analytics overlap and Baseline sits apart. The split should
be by _job_, not by feature:

| Surface       | Job                                        | Grain     |
| ------------- | ------------------------------------------ | --------- |
| **History**   | The log. What happened, day by day.        | One day   |
| **Analytics** | The instrument. What the log adds up to.   | A window  |
| **Baseline**  | The audit. Is the dataset trustworthy yet? | The study |

Concretely:

- **"Mood over time" moves out of History into Analytics.** A chart summarising
  a 90-day window is not a log entry. History keeps the window control, the day
  cards and the check-in history strip: that strip is one cell per day and its
  action is "go fill in Tuesday", which is log grain and a log action. Coverage
  as an _audit_ of the dataset already lives on Baseline.
- **Baseline does not change.** It stays deliberately dumb: coverage,
  distributions, per-variable descriptives, no findings, no comparisons. It is
  the page that says whether anything else on this list is safe to read.
- **Analytics becomes the only place a "finding" appears.**

---

## 2. The evidence gate

Every finding declares, in code, the sample it needs. Below that threshold the
card renders as _"needs 9 more days"_: visible, not hidden. Seeing the wait is
part of the instrument.

Proposed thresholds. These are judgement calls, but they are _stated_ judgement
calls, and they live in one constant table rather than scattered through the
computation:

| Finding shape                               | Gate                                     |
| ------------------------------------------- | ---------------------------------------- |
| Mean of one variable                        | n ≥ 5 observations                       |
| Spread (SD) of one variable                 | n ≥ 8                                    |
| IQR / quartiles                             | n ≥ 12                                   |
| A point on the time-of-day arc              | n ≥ 6 in that 2-hour bucket              |
| "Your low point is usually around X"        | n ≥ 20 total, and the winning bucket ≥ 6 |
| Day-of-week profile chart                   | n ≥ 4 per weekday                        |
| "Your lowest weekday is X"                  | n ≥ 6 per weekday (≈ 6 weeks)            |
| Weekend vs weekday split                    | n ≥ 10 per side                          |
| Habit adherence rate                        | ≥ 10 of its periods (days, or weeks)     |
| Routine run rate                            | ≥ 10 scheduled days                      |
| Routine start time vs plan                  | ≥ 8 days with both plan and start known  |
| Routine finish rate, each step's done rate  | ≥ 6 days it began                        |
| Routine stopping point                      | ≥ 6 unfinished runs                      |
| Task latency                                | ≥ 15 completed dated tasks               |
| Coverage, this window vs the last           | ≥ 10 days on the thinner side            |
| Response pace, straight-lining, same answer | ≥ 12 qualifying check-ins / answers      |
| A habit's usual time of day                 | ≥ 8 days with a timed completion         |
| Cycle-phase means                           | ≥ 2 complete cycles, ≥ 3 days per phase  |
| **Any two-variable relationship**           | **Not on the phone. Python only.**       |

### Gates decide whether to speak; intervals decide how loudly

Since _Precision, not just thresholds_ (§9), every stated finding also carries an
interval. The two are complements. A gate is a cliff on purpose: a pre-declared
minimum is a rule rather than a judgement made per card, and that is what makes
the list pre-registered. An interval is the continuous thing underneath it: a
rate from 29 days and one from 290 clear the same gate and should not look the
same. No threshold in the table above moved when intervals arrived.

### Why relationships are barred from the app

Not squeamishness: three specific defects, all of which the current
`computeInsights` has:

1. **Multiple comparisons.** Scan twenty variable pairs at the usual threshold
   and one comes back "significant" by construction. A phone screen that shows
   whichever comparisons cleared a bar is a machine for manufacturing false
   findings.
2. **Autocorrelation.** Consecutive days are not independent observations. Every
   n in a daily self-report study is smaller than it looks.
3. **Temporal leakage.** The evening items ask about the day just lived.
   Relating them to that same day's behaviour is not prediction; it is the same
   fact stated twice.

The app's honest ceiling is: _here is a pattern in one variable, and here is how
much of it I have seen._ Anything with two variables in it goes in the notebook,
where the caveats can travel with the number.

### Pre-declared, not discovered

The findings list is **fixed in code**. The app computes the same set every
time and gates each on its own threshold. It never searches for whichever
comparison currently looks strongest. This is pre-registration, in miniature,
and it is the single most important rule here.

---

## 3. Phrasing rules

Every finding must survive all four:

1. **States an observation, not a verdict.** "Completed on 4 of 11 scheduled
   days", not "you skip this a lot".
2. **Carries its n, always visible.** A finding built on 6 observations must
   look flimsier on screen than one built on 60.
3. **No recommendation, no nudge, no target.** Still baseline. An intervention
   contaminates the thing it is drawn from.
4. **No causal verb.** "Days with X show higher Y" is already too strong;
   prefer "on days with X, Y averaged 6.2; on days without, 5.4".

And no composite score. Ever. Not here, not anywhere.

### 3a. Where a language model is allowed to stand

One place, under one condition: **wording, never findings.**

The findings are computed and gated in `utils/analytics/`. A model may be handed
the finished sentences, the ones printed on the page, with anything the user
wrote in them (a routine's name, a step's title) replaced by a neutral phrase,
and asked to join them into a paragraph. It is never handed a check-in, a task,
a routine or a date, and never the user's own writing, so there is nothing for
it to analyse, no comparison for it to go looking for, and no user-written text
that could try to instruct it.

That boundary is the whole argument. §2 bars two-variable findings because a
process that scans for whichever pattern currently looks strongest manufactures
false ones; a model asked "what do you notice in this data" is precisely that
process in a friendlier voice, with the added defect that its search is
unauditable. Sending it data would not be a relaxation of the rule, it would be
the rule's exact failure mode.

**The output is verified, not trusted.** A fluent model summarising numbers will
eventually round one, invent one, add an encouraging clause, or explain one
finding by another, and none of those looks wrong on the page. So every
paragraph is checked before it is shown (`utils/analytics/phrasing.ts`):

1. no figure that was not in the source (omitting is fine, introducing is not);
2. no recommendation, nudge, target or grade: rule 3 above;
3. no causal or relational language: rule 4 above;
4. no essay: a rewrite far longer than its source has stopped summarising.

A paragraph failing any check is discarded whole, never repaired: a model that
broke one rule is not a reliable source for the rest of the sentence. The
computed statements stay on the page underneath either way, so the safe failure
is simply to show those.

**What the check cannot do**, stated plainly because it bounds the claim: it
compares numbers and scans vocabulary. It cannot tell that a number-free
sentence has attributed one routine's pattern to another, and it cannot catch a
banned idea paraphrased around every banned word. That residual risk is why the
paragraph is an addition to the page rather than a replacement for any part of
it, why the card names the model that wrote it, and why the whole feature is
**off by default and opt-in**: it is the only thing in the app that sends
anything to a third party, and that is a decision to be asked about rather than
assumed.

---

## 4. What happens to the existing insights engine

`src/utils/insights.ts:298` currently ships findings like _"Your focus improves
when a morning intention is set"_, gated at `nWith ≥ 3` / `nWithout ≥ 2`, and
computed from the retired `wellness_checkins` rows that the baseline inspection
found to be roughly two-thirds default-valued.

It is a causal claim, from five days, on data known to be partly fabricated by a
default. It is rendered in two places (`AnalyticsScreen`, `WeeklyReviewScreen`).

**Recommendation: retire `computeInsights` in Phase A**, rather than
re-tuning it. Its comparisons are the Tier-3 shape that this plan puts in
Python, and its inputs are the wrong table. `gratitudeAnalytics`,
`affirmationAnalytics`, `trendSeries` and `weeklyReview` are descriptive and
stay. `lifeAlignmentScore` is a composite score and should go the same way as
`computeInsights`: separately, since it owns a whole screen.

---

## 5. Phases

### Phase A: Move, and stop the bleeding

No new findings. Establish the split and remove the unsafe ones.

- Move the mood line chart from History into Analytics. History keeps the day
  log and the check-in history strip.
- Retire `computeInsights` and its two render sites.
- Add `src/utils/analytics/gate.ts`: the threshold table from §2, plus a
  `Finding` type that cannot be constructed without an `n` and a `gate`.
- Add `<FindingCard>`: renders either the finding or "needs N more".

Ships something honest on day one and removes the worst claim in the app.

### Phase B: Time of day

The richest untapped axis, and it needs no new logging: state rows carry
`recordedAt`, check-ins carry `timestamp`, task logs carry `completedAt`.

- **The typical arc**: `buildDayShape` already computes this and only Baseline
  draws it. Give Analytics a version with the day-shape and the arc's shape
  named in words ("your energy usually sits lowest between 14:00 and 16:00").
- **Morning → evening drift**, per measure. `slotDeltas` exists and nothing
  renders it. "On 14 of 21 days with both ends recorded, mood was higher in the
  evening."
- **Within-day spread**, which measure swings most inside a single day.
- **When you actually check in.** If check-ins cluster at 21:00 then "during the
  day" is a fiction, and the instrument should say so rather than imply
  coverage it does not have.
- **When you finish tasks**, from `completedAt`.

### Phase C: Behaviour and missingness

No self-report involved, so these become trustworthy fastest.

- **Habit adherence**: scheduled vs done per habit, and the weekday it most
  often lapses on.
- **Excused vs owned skips.** You record `keepStreak` and nothing reads it back.
- **Task latency**: typical days-past-due before completion, by priority and
  category.
- **Ritual skip pattern**: which ritual, and whether skips come singly or in
  runs.
- **Coverage decay**: is the logging rate falling? This one belongs on Baseline
  too, if it is falling, nothing else on this page is readable.

Missingness is the category nobody builds and it is genuinely informative here:
the brief already establishes that skipped days are disproportionately the hard
ones, which makes a skip a measurement rather than a hole.

### Phase D: Context

- **Cycle phase against energy, mood, sleep quality.** Probably the highest-value
  structure in this dataset, and it needs 2–3 full cycles before it says
  anything. Which is an argument for showing the _card_ early with the wait
  stated, so the countdown is visible rather than the feature being absent.
- **Medication adherence** against nothing at all, at first, just the
  adherence series.

Phase D is where the temptation to relate two variables becomes strongest. The
rule holds: the app shows each series and its coverage; the notebook does the
relating.

---

## 6. Blocked without new logging

Two ideas worth having, that the current schema cannot answer:

- **Habit time-of-day.** `completedDates` is a multiset of _dates_. There is no
  completion timestamp, so "you usually do this habit in the morning" is not
  computable. Needs a `completed_at` on the completion record: a schema change,
  and it only starts collecting from the day it ships.
- **Routine step drop-off.** `completedStepIds` / `skippedStepIds` reset daily
  and are never logged historically, so "routines usually die at step 4" cannot
  be computed retrospectively. Needs a routine step log.
- **Routine start time.** `started_at` holds today's and is cleared at midnight,
  so "planned for 07:00, usually begins at 07:30" is not computable. Needs a
  per-day start log, and one that captures the _planned_ time as it stood at
  the time of the run, since editing a routine's steps would otherwise rewrite
  what last month's mornings were measured against.
- **Substitution.** Running one routine instead of another left no trace at all,
  so a person who always runs _something_ was indistinguishable from one who
  runs nothing. Needs a swap log.

Both are worth doing _early_ precisely because they are only forward-filling:
every week of delay is a week of data that will never exist.

---

## 7. Testing

Follows the existing convention: pure functions in `src/utils/analytics/`,
unit-tested, screens thin.

The tests that matter most are the refusals, not the computations:

- A gate below threshold returns "not yet", never a number.
- A single-observation series yields no spread.
- A day-of-week profile with 3 weeks of data names no winning weekday.
- Nulls are never counted as zeros, in any aggregation.
- A finding's stated n equals the number of observations actually used.

---

## 8. Risks

- **Findings become the product.** The reason to open the app shifts from
  living the day to checking the readout, which changes the behaviour being
  measured. Mitigation: Analytics stays off the daily loop, same as Baseline.
- **Gates get loosened.** Any threshold in §2 lowered to make a card appear
  sooner should be a deliberate, recorded decision, not a tweak.
- **Two subjects.** Every finding here is within-person by construction, which
  is correct. Nothing should ever pool the two accounts.

---

## 9. Landed

### Logging changes (before Phase A, per §6)

Migration `0043_completion_logs.sql`: `habits.completion_log` and
`routines.step_log`. Both only fill forward, so they shipped ahead of the
analysis that will read them. `src/utils/completionLog.ts` owns the shape; the
two refusals it encodes (no time on a back-dated completion; a whole-routine
skip records no step decisions) are pinned by tests.

### Phase A

**A discovery that changed the shape of the phase.** `Analytics` turned out to
be a _retired route_: the screen compiled but was never registered, so
`computeInsights` was not reachable in the shipped app at all. "Move the chart
into Analytics" therefore meant building the screen, not editing it.

- `AnalyticsScreen` rewritten and registered as a live route, reachable from
  Profile alongside the baseline dashboard. Its previous contents (the life
  alignment score, the insight list, the mood-vs-productivity overlay) were
  the composite-score and two-variable shapes this plan rules out, and are left
  in git history rather than carried forward.
- Mood over time moved out of History. `buildMoodSeries`
  (`utils/analytics/moodSeries.ts`) is the pure computation; History keeps its
  window control, its day log and the check-in history strip.
- The mood series **starts at the first answer on the current 1–10 scale**. The
  retired 1–5 check-ins are excluded outright rather than converted or drawn on
  a second axis, and a window reaching back past the change opens at the change
  rather than on a run of empty days. Those rows are still stored and still
  exported with their `mood_scale`; they are simply not part of the
  measurement, which starts when the instrument settled.
- `computeInsights` removed, along with its render site in the (still retired)
  Weekly Review. The reasoning sits in a comment where the function was, so the
  next person to want one finds the argument rather than the gap.
- `utils/analytics/gate.ts`: the §2 threshold table, and a `finding()` that
  takes its claim as a thunk and only invokes it once the gate passes. A
  below-threshold statement is unreachable rather than merely unshown.
- `FindingCard` renders a finding or its wait, always with the n, never with
  verdict styling.

The Findings section is deliberately empty, and says so. Phase B fills it.

### Phase C: Routines (partial)

Migration `0045_routine_start_and_swap_log.sql`: `routines.start_log` and
`routines.swap_log`, both forward-filling only, shipped for the same reason 0043
was: every week without them is a week of data that will never exist.

The swap log was a behaviour change before it was an analysis one. Picking "run
the short one instead" used to open the other routine's player and change
nothing else: the original stayed in the day's plan as though it were waiting,
the routine actually run never appeared in the day, and by morning nothing
recorded that either thing had happened. A substitution is now written down as
one: the original stands down as **replaced**, the substitute takes over its
slot (inheriting its planned time), and the plan shows both.

`replaced` is kept distinct from `skipped` everywhere, in the store, the
timeline, and every count. Folding them together would make someone who always
runs something look identical to someone who runs nothing, which is the single
most misleading thing this roll-up could do.

`utils/analytics/routines.ts` is the computation: a day-by-day roll-up per
routine, then five gated findings on top of it, run rate, start time against
plan, finish rate given a start, stopping point, and what runs instead. Three
refusals are pinned by tests and matter more than the numbers:

- **No day before the routine existed is counted.** A routine created on Friday
  has one scheduled day in a 30-day window, not thirty.
- **A day with no recorded start is not a day with no start.** Start times exist
  only from 0045, and a routine can be finished without the log seeing a clock.
  Timing findings count _recorded starts_ and say so.
- **A skipped or replaced day never contributes a start.** Both actions clear
  the day's start; an entry surviving alongside either is contradictory data,
  and reading it back would let a morning that never happened set the median.

`what runs instead` is the one finding here with no evidence gate, deliberately:
a substitution is a discrete recorded decision rather than an estimate of a
proportion, so it is stated as a count ("replaced twice, both times by X") and
never as a rate, which is the thing that would have needed one.

Still open from Phase C at the time of writing: excused vs owned habit skips,
ritual skip patterns, and coverage decay. All three have since landed, see
_Silence counts_ and _Coverage, and the log read back_ below.

### Pointing at the gap (§2, §3)

A gate that says only "needs 4 more" is honest and blunt: it states the size of
the wait and nothing about where it is. A finding may now also describe **the
shape of the hole**: `gap` on a `FindingSpec`, rendered under the wait.

`gap` is the exact mirror of `statement`: that one is invoked only once the gate
passes, this one only while it has not. A finding can therefore never describe a
gap it does not have, and never carry a caveat about a claim it is already
making. Both halves are unreachable rather than merely unshown.

**No threshold moved.** This is not §8's "gates get loosened": nothing appears
sooner than it did, and the same sentences are gated on the same numbers. What
changed is the wording of the wait.

The line this walks, and why it is recorded here: "the thinnest weekdays are Tue
and Sun, 2 each" is a statement about the dataset's own coverage, which §1 puts
on the audit side alongside Baseline. "Log a check-in on Tuesday" is a nudge,
which §3 rule 3 bans outright. The two sentences carry the same information and
only one of them is allowed, so the difference is the whole feature.

That boundary is held by a test rather than by care:
`utils/analytics/gapWording.test.ts` runs every gap sentence the app can produce
through the same banned vocabulary the Gemini phrasing is held to
(`supabase/functions/_shared/phrasingRules.ts`). The verifier was written for a
model's output; the gap strings are written by hand, which is precisely the case
where nobody is checking.

Three gaps ship with it:

- **Weekday claims** name which weekdays are thinnest, not just how thin. All of
  them when several are tied: naming one of two is a true sentence that leaves
  out half the reason the claim is waiting.
- **Task latency** says how many completed tasks had no due date. That is almost
  always what the wait is made of, and "needs 4 more" otherwise invites the
  reasonable but wrong conclusion that the app is not seeing the work.
- **Morning → evening drift** says how many days have one end recorded and not
  the other, because a half-recorded day contributes nothing.

Findings whose gap is just "fewer observations than the gate" say nothing extra.
An empty gap is better than a sentence restating the shortfall in longer words.

### Phrasing (§3a)

`supabase/functions/phrase-findings`: a Deno edge function holding the Gemini
key in function secrets. The app is a static PWA, so a provider key in the
bundle is a key on the internet; the Supabase anon key is safe there only
because row-level security makes it so, and no such property exists for this
one. The function requires a signed-in user, or it is an open proxy anyone who
finds the URL can bill.

`utils/analytics/phrasing.ts` holds the instruction and the verifier side by
side, on purpose: the prompt is a request and the verifier is the guarantee, and
keeping them in one file makes it hard to change one without looking at the
other. The verifier also runs on the client as well as in the function: the
function is a deploy target that can drift, and the last check before anything
reaches a screen belongs on the device that owns the screen.

Not deployed means not available: `phraseFindings` returns `unavailable`, the
card renders nothing, and Analytics is exactly what it was before.

### Silence counts (§2, Phase C)

**An occurrence that came round and was not logged is a miss.** Not a hole in
the dataset to be stepped around: the thing was due, nothing was recorded, and
the denominator says so. The app already read that way for routines, `ran / all
scheduled days`, and the roll-up now states the rule where it can be seen, and
holds it in the three places it was not held.

`utils/analytics/habits.ts` is new, and the habit roll-up moved into it for the
same reason the routine one has its own file: a period stopped being "a day in
the window". Three refusals come with it, and all three exist because once
silence counts against you, the edges of the window decide the number:

- **No day before the habit existed is counted.** A habit created on Friday had
  thirty scheduled days in a thirty-day window and twenty-nine manufactured
  misses: a week-old habit read as 3%. The routine roll-up refused this from
  the start; the habit one never did, and neither did the research export, which
  is the worse of the two because a notebook cannot see the misses were invented
  (`utils/research/dataset.ts`, pinned by a test).
- **A period still in progress is not a miss.** A habit due today, at ten in the
  morning, has not been missed; it has not happened yet. Today joins the count
  once it is _decided_ (the target met, or a skip recorded) and routines get a
  sixth outcome, `pending`, so today keeps its cell in the strip without being
  counted in either half of the rate. Before this, every rate fell at midnight
  and climbed back as the day was lived, which is movement in the instrument
  rather than in the behaviour.
- **A period is the habit's own, not the calendar's.** `isHabitDueOn` answers
  "may this be logged today", which is true every day for a weekly habit, so a
  3×-per-week habit that did everything it planned reported **12 of 30, 40%**.
  Its period is the week, the window holds whole weeks only, and completions are
  credited up to the target: twelve of twelve. The same change stops a
  multi-count habit taking credit for a whole day on one of three.

**No gate moved**, per §8. What changed is the grain `n` counts in, which is
also what it was always documented as counting ("≥ 10 scheduled occurrences").
A once-weekly habit now waits ten weeks for its rate rather than stating one
from thirty days: a wait in weeks is the honest reading, and the old number
looked ten times better evidenced than it was.

**The detail line is the other half of the feature.** A rate says how much was
missed; the split says what the misses were made of:

> 9 missed: 7 with nothing recorded, 1 set aside as excused, 1 owned as missed.

Silent first, because it is almost always the largest category and it was the
one the old wording left out: a habit nobody has thought about for a fortnight
was indistinguishable from one deliberately set aside twice. `untouched` stays
distinct from `skipped` in the routine detail for the same reason: both are
misses and the rate treats them alike, but one was a decision and the other was
silence, and a month of each reads differently.

A young habit's wait now also names its shape, per _Pointing at the gap_: "the
habit is 6 days old, so this window holds 6 scheduled days rather than a full
30". `gapWording.test.ts` covers it, which meant adding a habit to the fixture
every gap is drawn from: the suite claims to reach every gap the build can
produce and it was reaching none of the habit ones.

One fixture bug surfaced on the way and is worth recording, because it had been
silently shifting dates for as long as the file existed: `findings.test.ts` built
its dates with `toISOString().slice(0, 10)` from a local midnight, which in any
zone east of UTC returns the day _before_ the one asked for. Every fixture sat
one day off its intention: locally, never in CI.

### Coverage, and the log read back (Phase C, closing it)

The last two open items from Phase C, and they turn out to be one subject: how
much the instrument saw, and what it was told about the days it did not.

**Coverage decay** (`utils/analytics/coverage.ts`) is the one finding on the page
that is _about the page_. Everything else describes a stretch of a life; this
describes how much of that stretch was recorded, and if it is falling then every
other claim is being made about a thinner and thinner slice while its own `n`
goes on looking healthy. So it leads the findings list, and it is the headline of
the record view, which until now opened with "everything above is only as
readable as the days behind it", a true sentence carrying no number. The sentence
is still there, as the fallback for a window that cannot support one yet.

Shape borrowed from `compare.ts`: one variable, two stretches of calendar, stated
with a direction and no colour. A share that fell is not a failure and a share
that rose is not an achievement.

Two refusals, both at the edges, and both the same refusal the habit roll-up
needed:

- **A day before the record begins is not a day with nothing recorded.** It is a
  day before the instrument existed. Without this, a new account's first window
  compares a month of logging against a month of pre-history and reports a
  transformation: the most flattering and least real number this file could
  produce. At the limit, an empty dataset: thirty silent days would be stated as
  0% coverage against 0%, which is a claim about a study that has not started.
  Both windows are empty instead, and the gate says so.
- **Today is not a silent day until it is over.** A day you might still log
  tonight is not a day you did not log.

Coverage counts the retired 1–5 check-ins, deliberately, where the mood series
excludes them: the series is a measurement and they are a different instrument,
but coverage asks whether the person showed up, and they did.

**Ritual skips** (`utils/analytics/rituals.ts`) read back the missingness log:
`ritual_skips` has recorded every "not today" since migration 0040 and nothing
has ever looked at it. The finding is a **count and never a rate**, which is the
whole design:

> Stood down 4 times in this window: one run of 3 days and 1 single day.

A rate looks obvious here, since the rituals come round daily. It would be
wrong. A skip is only recorded when the person was in the app to press it, so a
denominator would pool "I was here and chose not to" with "I was not here at
all": the exact distinction the log exists to preserve. The count is stated,
its shape is described, and the denominator is left to the coverage finding,
which is the thing that actually knows how many days the app saw.

Note the inversion against _Silence counts_, because it looks like an
inconsistency and is not: an unlogged habit occurrence **is** a miss, because the
occurrence either happened or did not. An unrecorded ritual decision is **not** a
skip, because there the record of the decision is the measurement. Counting
silence depends on whether silence is evidence about the behaviour or evidence
about the logging.

Ungated, for the reason `substitutions` is: a recorded decision is not an
estimate of a proportion, so one skip fully supports "stood down once". And a
ritual nobody stood down produces no card at all: the absence of a decision is
not a finding, and three cards saying zero is three lines of page saying nothing
happened.

`utils/analytics/runs.ts` is the arithmetic the two share: six missed days in one
stretch is a week that went wrong and six scattered across a month is ordinary
life, and both report as six. `runsPhrase` returns _null_ when every day stands
alone, because "3 single days" after a sentence that already said "3 times" is
the same fact twice.

The gap-wording guard gained an empty-dataset pass. Some gaps only exist before
anything has been recorded, the coverage one says there is no coverage to
describe, so the sparse fixture, which has a day in it, was reaching none of
them.

### Absent, present and silent (§10b, 11 and 12)

Migration 0049, `app_days`: what the app knows about a date _apart from its
content_. One row per day, and it answers the question every adherence rate in
this app has silently assumed an answer to.

The assumption is in _Silence counts_, two entries above: an occurrence that came
round and was not logged is a miss. That is right, and it is only right if the
person was there to not do it. Until now nothing in the schema could tell

    "I did not do it", an observation about behaviour
    "I was not here at all", an artefact of the measurement

apart, and the two are not the same kind of fact. `ritual_skips` (0040) closed
the gap for the two rituals, and only for days the person was in the app to press
Skip.

Two columns, from the two ends:

- **first_open_at / last_open_at**: the app came to the foreground. Recorded
  automatically, which is the point: it exists for days nothing else does.
  `useRecordAppOpen` fires on cold start, on every background → foreground, and
  at the first click, key or scroll of a day that began with the app open. _Until
  January 2027 midnight itself counted, so a tab left open marked each new day as
  opened at 00:00. In days before then, an open time just after midnight says
  little, and a day opened but silent may have been a day away._
- **closed_at**: the person recorded that there was nothing more to log for that
  day. A decision, the same kind of fact as a ritual skip, offered the morning
  after on a quiet dashboard row whose two answers both record something: fill
  the day in, or say there was nothing in it. Dismissing records nothing, which
  is also an answer, because the open log already knows the app was here. _Today
  stopped asking in December 2026: the row was mostly waved away. Days already
  closed keep their closing, and no new ones are made._

**Why timestamps and not an `opens` counter.** A count would be the one number in
this app that is wrong by design: two devices incrementing it, last write
winning, loses whichever count landed first. `least` and `greatest` on two
timestamps commute, so the row converges whatever order the writes arrive in,
and the analytical question is whether the app was there that day, not how often.
That merge cannot be expressed in a PostgREST upsert, so the three writes are
database functions and the rule lives beside the table rather than in a client
that could drift from another client. `security invoker`, so the owner policy
still decides and `auth.uid()` is the only user id they will ever write.

Verified against a throwaway local stack rather than asserted: an offline device
flushing a 07:00 open after another device's 09:00 one keeps 07:00; a second
closing does not re-date the first; an open after a closing leaves it alone;
closing a day that was never opened works, which is the ordinary case; reopening
drops the closing and keeps the open times, because those are an observation and
not the person's to retract; and `anon` is refused execution outright. The pgTAP
suite caught a missing `replica identity full` on the way, without it a DELETE
carries only the primary key and realtime cannot apply the owner filter to it.

**What reads it back.** Coverage's detail line, which until now could say only
how many days were blank:

> Longest stretch with nothing recorded: 4 days. Of the 4 days with nothing
> recorded, 2 were closed as having nothing to log. The app was not opened on 1
> day of them.

The two counts overlap (a day is closed the morning after, so a day can be both)
and are stated as separate facts rather than as a partition, which is what they
are. And the third refusal is the first one again: **a day before the open log
began is not a day the app was not opened.** `app_days` fills forward only, so
every day before it shipped has no row, and reading that as an absence would
announce that the app went unopened for the whole of the dataset's history. The
export says `null` there for the same reason, never `false`.

Three new columns on the research export (`app_opened`, `first_open_at`,
`day_closed`) because this is what the data is _for_: the brief's claim that
skipped days are disproportionately the hard ones is a claim about missingness,
and it cannot be checked while a blank day has only one reading.

The demo seeds it too: four days the app was never opened (the trip, the worst of
the flu) and three unrecorded days closed the morning after. A demo in which
coverage can only count blank days would not show the half of this that matters.

### Precision, not just thresholds (a methodology pass)

Every claim the app had ever made was a point estimate. "Logged on 9 of 29
scheduled days (31%)" is true about the 29 days and silent on the only question
a reader has, whether 31% is what the habit _is_ or what a thin month looked
like. For 9 of 29 the honest answer is 17% to 49%.

`utils/analytics/estimate.ts` is the layer every number is now expressed in,
tested against published figures rather than against itself, because statistics
code is the easiest kind to get confidently wrong: every function returns a
plausible number for every input.

| Quantity                | Method                                                       | Why this one                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A proportion            | Wilson score interval                                        | The normal interval is wrong exactly where this app lives: "0 of 8" gets a width of zero. Wilson behaves at small n and at 0% and 100%.                      |
| A median                | Order statistics (exact binomial ranks)                      | Days past due and minutes late are skewed and bounded; this assumes no distribution at all. Null below six observations, where no pair of ranks reaches 95%. |
| A mean                  | t-interval on the _effective_ n                              | See below.                                                                                                                                                   |
| "The lowest of several" | Non-overlap with the runner-up                               | See below.                                                                                                                                                   |
| A longest run           | Against the Erdős–Rényi expectation for the habit's own rate | See below.                                                                                                                                                   |

**Effective sample size** is the correction that matters most, and the one this
plan argued for in §2 and then never applied: "every n in a daily self-report
study is smaller than it looks." Consecutive days are not independent, so a
month of them carries less information than thirty separate observations. The
standard AR(1) correction, n·(1−ρ)/(1+ρ), with ρ estimated from genuinely
adjacent calendar days: a gap breaks adjacency, and pairing by position in the
array would read a sparse month as a smooth one. Negative ρ is floored at zero
rather than allowed to inflate n.

It changes what the cards say, visibly. Two habits logged on 14 of 29 days:

| Shape           | Rate | Interval   |
| --------------- | ---- | ---------- |
| Two long runs   | 48%  | 17% to 90% |
| Every other day | 48%  | 31% to 66% |

Same rate; one of them is nearly no evidence at all.

**Picking a winner.** The lowest of seven weekdays and the lowest of eight
two-hour windows are the smallest of several noisy numbers: the
multiple-comparisons problem §2 bars between variables, arriving inside one.
Each extreme is now tested against the candidate next to it, by non-overlap of
the two intervals, which is stricter than a test of their difference at the same
level and is the conservative direction for a claim chosen by being smallest.
The two weekday ends are judged separately: a clearly lowest Monday is still
lowest on a week whose other six days are tied at the top, and the first version
of this suppressed it.

That needed a third card state. Besides _stated_ and _waiting_ there is
**blocked** (`blockedBy` on a `FindingSpec`): enough observations, and the claim
still withheld. A progress ring filling toward a threshold already passed would
be a lie about what is missing, and more days may never fix it.

**Whole-week windows.** 14/30/90 became 14/28/91. A 30-day window holds four of
some weekdays and five of others, so comparing two of them compared two
different mixes of weekend and weekday and called the difference a change.
Whole weeks remove the confound instead of adjusting for it.

**The longest run.** A maximum is the worst-behaved number on the page: the
longest streak grows with the window at an unchanged rate, because there were
more chances for one. So it is never printed alone. It is stated against what
the habit's own rate would produce by chance in a window that size, and remarked
on only when it clears that by two days. On the demo, two habits at 86% with
identical intervals: one's best run of 6 is what 86% throws up; the other ran 15
against an expected 12. There is deliberately no leaderboard of streaks across
habits: `LoggingCalendarCard` already states why a streak of _doing_ invites
gaming the thing measured, and a ranked list is a score to defend.

**How every interval is worded.** "Consistent with a rate anywhere from x to y",
which is what a confidence interval means. Not "a 95% chance the value is in
here", which is the reading people reach for and is wrong.

**What this does not fix, stated rather than hidden:**

- _Stationarity._ The effective-n correction assumes a roughly stable rate with
  carry-over on top. A habit done daily for ten days and then abandoned is two
  rates, not one noisy one; its interval goes wide, which is the right answer
  for the wrong reason.
- _Adjacent windows are not independent._ Coverage's this-window-against-the-last
  interval treats them as independent samples, so it is a floor on the
  uncertainty, and the card says so.
- _Missingness is not at random._ Every mean is over recorded days, and the
  brief's own finding is that unrecorded days skew hard. Nothing corrects for
  it: a correction would need a model of _why_ a day goes unrecorded, built
  from the data it is meant to repair. It is stated on the page instead, in the
  reading guide, next to the coverage that measures it.

**The screen**, rebuilt on top: five views instead of eight (the day, week and
trend were three tabs for one question; habits and routines two for another),
one claim anatomy on every card (the claim, how far it could move, what it was
made of) and a short _How to read this_ on the page, because a reader who does
not know that days in a row count for less than days apart will read "17% to
90%" as the app being evasive.

### How the answers were given, and why habits were set aside (0050)

The two §10b items that still needed new logging, built with the methodology
pass already in place rather than as raw counters.

**Check-in duration** (`daily_state_checkins.duration_ms`), how long the screen
was open and in the foreground before saving. `useAnswerTimer` returns null once
the app has left the foreground at any point, because from then on elapsed time
is time in a pocket; an edit keeps the duration of the answer it edits, because
moving one slider takes two seconds and would read as carelessness. Captured
raw, with no threshold: the rules live in the analysis, where they can change
and be rerun over everything collected. A rule applied at capture destroys the
data it disagrees with.

Two careless-responding indices read it back, on the record view only. Telling
someone mid-ritual that they answered quickly would change how they answer:
the measurement contaminating itself.

- **Speeding, against yourself.** The one-shot-survey version flags anyone under
  a fixed pace. That is wrong for a daily instrument: check-ins get faster as the
  questions become familiar (the practice effect, one of the most reliable
  findings in ecological momentary assessment) and people read at different
  speeds. So pace is per question answered (an eight-question morning and a
  four-question midday are not comparable as wholes), and a check-in counts as
  rushed against **this person's own median in the same window**: under half of
  it. A screen open over fifteen minutes was left open, not answered slowly, and
  is set aside and counted.
- **Straight-lining.** Every question given the same number, judged only on
  check-ins with four or more answers: three of three the same is often just a
  level day. Worth noticing, not proof: the questions point in different
  directions, but a day that is a six about everything is a real day, and the
  card says so.

**Skip reasons** (`habits.skips[].reason`, JSONB, no schema change): ill,
travelling, no time, forgot, chose not to, other; optional, never preselected,
because a default reason is the app's choice recorded as the person's.

The read-back is counts, never a rate and never a named winner, and carries the
selection problem in its own detail line: **reasons exist only on skips someone
recorded, and recorded skips are not a random sample of missed days.** The
silent misses, usually the largest category, carry no reason, and are
plausibly mostly "forgot". A tally reading "mostly no time" describes the skips
people stopped to explain. A skip from before reasons existed has none, which is
never filed as `other`.

The demo seeds durations with a practice effect (about five seconds a question
three months ago, two and a half now), a few rushed check-ins, interrupted ones,
one left open on the table, and derives skip reasons from the notes it already
had, leaving the oldest without one so the card shows that case too.

**Found on the way, fixed separately:** `mapDailyState` had narrowed `slot` to
morning-or-evening since before midday became a slot (0044). Every midday
check-in read from the server arrived as a morning one and collided with the
real morning on the (date, slot) key; the midday answer vanished locally the
moment it synced. The server rows were always right, so the next load recovers
every affected day.

### Where the time goes, when habits lapse, and when you were away

Three §10 items that turned out to need no new logging: the data was already
stored and nothing read it.

**How long a routine takes** (`runTiming`, `routines.ts`). Every step decision
carries a timestamp, so a step's duration is the gap to the decision before it,
or to the recorded start. Three gaps are refused rather than counted: a skipped
step (the time it took to decide not to); a **batch tick**, any decision within
fifteen seconds of a neighbour on either side, both sides, because the first
tick of a batch carries all the time before it and would credit the whole
routine to step one; and a gap over two hours, the routine left and resumed.

The claim is the whole run (start to last decision on a finished day, median
with its order-statistic interval) because batch ticking breaks per-step times
and leaves the total intact. Per-step medians go in the detail, each only with
six timed runs of its own, against the step's planned minutes; no "slowest step"
is named, since that is a winner picked from a field. On the demo: a 63-minute
morning that usually takes about 79, the stretch, shower and breakfast each
running five minutes over, and twelve batch-ticked steps set aside and counted.

**The weekday a habit lapses on** (`lapseWeekday`, `habits.ts`). Miss rate by
weekday, every scheduled weekday needing six occurrences (in practice: the
thirteen-week window), and named only when its Wilson interval clears the
runner-up's. Usually it returns nothing, which is the honest answer: most
habits are not missed on a particular day, and naming one anyway would be the
app finding a pattern because it went looking.

**Days answered from another timezone** (`away.ts`). Home is the zone the whole
record is mostly answered in, not the window's: a trip filling a fortnight's
window is still a trip. Listed, never compared: "habits were logged on 40% of
away days against 85% at home" is a two-variable claim, and a trip is the most
confounded comparison there is. The export already carries each day's zone for
the notebook. And it only sees trips that cross a zone: the demo's Cape Town
trip from Johannesburg is invisible to it, which is why the day-context travel
tag exists too.

### The question the logging was for

Everything in _Silence counts_, _Absent, present and silent_ and 0050 was
collected so one claim from the study brief could be tested: that the days with
nothing recorded are the hard ones. It lives in Python, because it relates two
things and §2 keeps those off the phone.

**Schema 4: the occurrence table.** One row per scheduled habit occurrence,
outcome (logged, partial, excused, owned, silent), skip reason, whether the app
was opened and the day closed, whether a completion was ticked on the day it is
for. Built with `buildHabitPeriods`, so the export and the screen share one
denominator by construction. Habits leave the app as an id and a category,
never a name, like every other free-text field. `logged_same_day` follows the
open log's rule: null before completion timing began, and false after it means
back-dated, since back-dated ticks are stored untimed on purpose.

**`02_missingness.ipynb`.** Missing-not-at-random cannot be tested from the data
it hides, on a blank day, how the day felt is exactly what is missing. So the
notebook tests a consequence: mood carries over, so if blank days are hard the
recorded day _before_ one should already look worse. The primary question,
direction and what would count as support are written at the top before any
data is read; everything else is labelled exploratory. Intervals are
moving-block bootstrap with week-long blocks, because an ordinary bootstrap
treats correlated days as independent. Lag-1 autocorrelation is reported beside
every contrast, because without carry-over the method has no power and a null
result means nothing, and the notebook says that rather than "no evidence of a
problem".

The method was checked before it was trusted: on generated data with the effect
planted it finds it (interval below zero); with none planted the interval spans
zero. On real data it refuses until there are five gaps and eight days on each
side: weeks away, since the open log began in October.

**The fixtures that should have caught the loader bug now do.**
`researchExport.fixture.test.ts` generates the Python suite's fixtures through
the real exporter and fails when they differ, so an export change is a red CI
run until the loader has seen it. That is how the occurrence table arrived: the
fixture changed, the Python tests were written against it, and only then did the
loader learn the columns.

### Drawn, not written: the screen rebuilt around the numbers

The methodology pass made every number honest and expressed all of it as more
sentences. The screen read as a column of near-identical grey cards, three
lines of small text each, and the intervals, the carry-over correction and the
separation tests were invisible unless every caption was read. This rebuild
changes nothing in the statistics; it makes them visible.

**One visual unit: a dot and its range** (`viz/RangeDot`). Where the dot sits is
the value; how long the bar is says how much the data pins it down. Two habits
at 86% with different bars stop looking alike, which a sentence never managed.
One hue throughout: a range is not a verdict.

**Findings carry their numbers, gated.** `FindingSpec` gained `figure` (the
headline) and `estimate` (value, range, axis), invoked only once the evidence
gate passes, like `statement`. The habit list used to parse "29 of 30" back out
of a sentence to draw a bar; nothing parses prose now.

**The page leads with the record** (`RecordHeader`): one figure, how much of the
window was recorded, over a strip of the window's days coloured by what each one
was, recorded, closed (an outline: an answer, and empty), app not opened, or
opened and silent, with counts in the legend. `buildRecordDays` uses the
notebook's classification so the screen and the analysis call a day the same
thing.

**Tiles, not cards** (`FindingTile`): what it is about, the range drawn, the
figure, one line of claim, and "How sure?" behind a tap. Three states drawn
differently: stated, waiting (a neutral bar filling toward the gate, no
figure), blocked (its reason, no bar). A count with no interval says "Details",
not "How sure?".

**Several estimates share an axis** (`viz/ForestPlot`): habits as rates, the
week's seven days on the 1–10 scale, and this window against the last as
changes around zero. Rows keep the caller's order and are never sorted by value:
a ranking is a score. Where two ranges overlap the two numbers cannot be told
apart, which is the rule the weekday claim uses, now visible rather than stated.

**Routines show planned against usual** (`viz/Dumbbell`), one step per row, the
overrun as the length of the line; each routine finding is a compact row with
its own range, since a share, a start time and a step cannot share an axis.

Replaced: `FindingCard`, `AdherenceList`, `WeekdayProfileCard`,
`WindowCompareCard`. Checked in the demo at desktop width and at phone width,
where two things only a phone showed were fixed: habit and step names truncated
to one line (they are the person's own words, so they wrap), and untouched and
today cells in the routine strip vanished against the dark card.

### When habits get done

`buildHabitTimeFindings` (`habits.ts`) reads the tap time every same-day
completion has carried since 0043: one time per day, the first, a habit done
eight times a day is one day that started at 08:00, and the median of those,
with its order-statistic interval. Drawn on a shared clock axis on "What you
did", with each habit's reminder marked on its own row, so "reminder 07:00,
usually logged 07:13" is visible without reading.

Two refusals. A completion ticked on a later day carries no time, by design, so
it is left out and counted, never placed at a plausible hour. And (found by
the demo, which had no times at all) an untimed completion only means
"back-dated" from the day timing began; before that every completion is
untimed because it is older than the clock, and the first version would have
called months of ordinary ticks after-the-fact. Same rule as the app-open
column. Gate `completionTime: 8`, the shape and reasoning of
`routineStartTime`.

### The same answer, day after day

`sameAnswerFindings` (`responseQuality.ts`): for every question each slot
asks, how often it got its single most common answer, and how many of the
scale's ten answers were used at all, "answered 6 on 15 of 23 check-ins; 3 of
the scale's 10 answers used, from 5 to 7". The across-days sibling of
straight-lining, drawn as one plot per slot on the record view under _How the
answers were given_.

Nothing on the check-in is defaulted, so this is not the retired wellness
check-in's problem of answers left where the form put them. It is the question
that remains when every answer is tapped: a steady answer is a steady truth or
a habit of tapping the same spot, and the app cannot tell which. Either way a
measure that barely moves cannot show a pattern through the day or the week,
which is why it is worth seeing before reading those.

Decisions, and why:

- **Per slot.** Morning and evening energy are two series; pooled, a 7 every
  morning and a 4 every evening read as split down the middle.
- **Every measure, in the instrument's order, no cut-off.** A threshold, "more
  than half the days at one answer", would be a verdict on what a steady
  answer means. The demo shows why it would be a bad one: with answers rounded
  from a smooth day, most measures sit at their most common answer on 40–60% of
  days, which is what ordinary 1–10 self-report looks like.
- **Ties named, not broken.** "4 or 6 most often: each on 4 of 12".
- **The range on effective n**, from the daily series of "gave that answer",
  as everywhere else: the same answer in long runs is one stretch of days, not
  many looks.
- **One bias stated, not corrected.** The most common answer is chosen after
  looking, so on a short window its share runs high: twelve answers spread
  evenly over ten values still put one value three times. The gate is the
  response-quality twelve.

Alongside: an opened plot row now leads with its statement, which carries the
count the percentage was made from. Habit rows get the same line, so "86%"
opens onto "Logged on 24 of 28 scheduled days" rather than straight into the
interval.

### A habit in its own periods

Built for the multi-count shape (§10a, 8), and it found that three numbers
were counting a habit in the calendar's units rather than its own.

**The shape.** A habit done several times a period now says what each period
was: "Of 27 days: all 8 on 21, some on 2, none on 4." The rate alone could not
tell not doing a habit from not finishing it: 75% of glasses is six every
day, or eight on three days in four and none on the fourth. Recorded skips
among the short days are named when there are any; a short day without one is
already in the shape.

**Evidence is counted in periods.** A multi-count habit's `n` was its planned
times, so eight glasses a day cleared the gate of ten in two days, and the
range treated 216 glasses as 216 independent observations. The gate now counts
the habit's periods (days, or weeks) as it already did for a once-weekly
habit, and the range is computed on an effective n between the periods and
the times: the quasi-binomial dispersion of the per-period shares says how
much the times inside a period go together, bounded so a record is never worth
more than its times nor less than its periods. An all-or-nothing record is
worth exactly its periods; a steady six-of-eight is worth more. On the demo,
Drink water's range went from 78–88% to 65–93% over four weeks: the
same 83%, said with the uncertainty it has. A 3×-weekly habit now waits for
ten weeks before it is stated, where it used to be stated in four on twelve
sessions.

**Runs and carry-over in the habit's own sequence.** "Longest run kept" and
the lag-one correction both looked for neighbouring calendar days. A weekly
habit's periods are a week apart and a Monday–Wednesday–Friday habit's are
two or three days apart, so for both every run was "1 day" and the carry-over
correction never applied. Both now walk the habit's periods in order: a
weekly habit kept twelve weeks running reads "Longest run kept: 12 weeks", a
Monday–Wednesday–Friday one "7 scheduled days". For a multi-count habit a gap
is a stretch with nothing in it; a day short of the target is not empty.

### Each step, once a run began

`stepRates` (`routines.ts`): for every step of a routine, how often it was done
on the runs that began, finished ones included, drawn in each routine's card
as one row per step on a shared 0–100% axis, in the routine's own order. The
stopping point names the one step an unfinished run most often stops at; a step
skipped on most mornings that still finish is invisible to it, and on the demo
that is the more useful thing to see ("Stretch & movement: done on 8 of 13 runs
that began; skipped on 3, left undecided on 2").

Three outcomes, kept apart: done, skipped (one at a time, or every
non-essential step at once on an essentials-only day, the detail says which
steps such a day keeps, when the routine marks any), and left undecided on a run
that stopped before the step. Only the first counts as done.

A step is counted from the first run it appears on in the step log, never
before. One rule for two silences: runs from before the step log existed (0043)
and runs from before the step was added both show the step undecided, and
counting either would invent misses. The runs left out are counted and said.
Gated at `routineFinish`, the finish rate's six, since the denominator is the
same: runs that began.

Alongside, the routine run, start and finish rates pair the routine's scheduled
days in order rather than calendar days for their carry-over correction: the
same fix as _A habit in its own periods_, and now one helper,
`effectiveNOfSequence`, for both. A Monday–Wednesday–Friday routine had no
calendar neighbours and the correction never applied.

The demo now has mornings that began and stopped part-way, and a step on each
main routine that is sometimes skipped, so the stopping point and the step rows
have something to describe.

### What “4 weeks” holds

`windowCaption` (`coverage.ts`), one line under the window control: the dates,
and the days the counts stand on when that is fewer than the label,
"15 Jul – 13 Oct · the record starts 16 Jul, so 90 days of it are in view.
Today is never a miss while it is still going."

Only what shortens the window for everything on the page at once is said
there: a record that starts inside the window, and today. What shortens one
finding only says so in that finding: a habit younger than the window already
explained itself while it waited, and now keeps saying it once it is stated,
since "of 12" in a four-week window otherwise reads as sixteen missing days.

"Today is never a miss while it is still going" is the one wording true of every
finding: coverage counts today once something is in it, a habit once it is
decided, a routine once anything is recorded against it. "Once something is in
it" would have been wrong for a habit at three glasses of eight.

### Two versions of a question

`INSTRUMENT_CHANGES` (`constants/instrumentChanges.ts`): every dated change to
what the check-ins ask, one row per affected question, with the old wording or
scale and where it is recorded. From the git history and the migrations, three
dates so far:

| Date   | What changed                                                                                |
| ------ | ------------------------------------------------------------------------------------------- |
| 27 Aug | Quick mood from 1–5 to 1–10; the quick check-in begins asking energy and stress (0041)      |
| 1 Sep  | Midday becomes a state check-in asking the momentary block (0044)                           |
| 1 Sep  | Morning energy, stress and anxiety and evening stress and anxiety reworded to "… right now" |

Nothing adjusts a number: there is no honest conversion between two
questions. A window that crosses a date keeps every reading and says so next to
the figure it affects:

- under the window control, a line naming every change inside the window;
- on the window comparison, which reads twice the window: its headline, and the
  row of each measure whose questions changed, including a new slot joining a
  pooled daily mean, which changes what is averaged as surely as a rewording;
- on each per-question row in _Every measure, averaged_ and _The same answer,
  day after day_, with the old wording quoted.

A change on a window's first day is not crossed: everything inside is the new
version.

**Kept honest by a test, not by memory.** `instrumentChanges.test.ts` snapshots
the questionnaire word for word (every question, its scale labels, which slot
asks it, the scale) and fails on any edit until the snapshot is updated; the
snapshot's own comment says to add a ledger row first. A second test holds every
rewording's `after` to the question as it is asked now. The quick check-in's
questions are not under the snapshot yet; its one change, 0041, is in the
ledger by hand.

**Exported.** Schema 5 adds `instrument_changes` to the JSON export, and
`Export.instrument_changes` in the loader, so a notebook can split a series at
the date instead of reading prose. A schema 4 file loads with a warning naming
both dates.

---

## 10. Ideas not yet committed

A brainstorm, kept here rather than in a scratch file so that the ones not taken
up are a record of a decision. Nothing in this section is scheduled, and some of
it should not be built.

### 10a. Readable from what is already stored

1. ~~**Do the misses come in runs or scattered?**~~: **partly landed**: each
   habit states its longest run kept and longest gap, against what its own rate
   would produce by chance. A full count of maximal runs is still open.
2. ~~**Coverage decay**~~: **landed**, as this window against the one before it,
   leading the findings list and heading the record view. See _Coverage, and the
   log read back_.
3. **Same-day or back-dated?** `completion_log` (0043) carries the time a
   completion was tapped, so comparing its day to the date it was logged _for_
   is free: "logged the same day on 14 of 20, back-dated on 6". A data-quality
   measure, and the honest caveat on every timing claim.
4. ~~**Habit time of day**~~: **landed**: each habit's usual time of first
   completion, against its reminder. See _When habits get done_.
5. ~~**Which weekday a habit lapses on**~~: **landed**, named only when it
   stands clear of every other weekday. See _Where the time goes_.
6. ~~**Per-step completion rate**~~: **landed**, for every step, finished
   runs included. See _Each step, once a run began_.
7. ~~**Ritual skips**~~: **landed**, as a count with its run shape and
   deliberately no rate. See _Coverage, and the log read back_.
8. ~~**Multi-count shape**~~: **landed**: all, some or none, per day or week.
   See _A habit in its own periods_.
9. ~~**Decided days on the window label**~~: **landed**, as a line under the
   control. See _What “4 weeks” holds_.
10. **Occurrence coverage on Baseline.** The audit page counts check-in
    coverage; it says nothing about how many scheduled occurrences carry a
    record either way, which is the same question for behaviour.

### 10b. Worth collecting, cheaply, forward-only

Each of these only fills forward, so every week of delay is a week of data that
will never exist: the argument §6 made for 0043 and 0045.

11. ~~**Close the day**~~: **landed**, as a quiet row on the dashboard the
    morning after a day with nothing in it. See _Absent, present and silent_.
12. ~~**An app-open log**~~: **landed**, and synced rather than local-only:
    opening the laptop and not the phone is still the app being open, so a
    device-local log would answer the question wrongly. See _Absent, present and
    silent_.
13. ~~**A skip reason**~~: **landed** (0050). See _How the answers were given_.
14. ~~**Per-step durations**~~: **landed**, from the step log's existing
    timestamps. See _Where the time goes_.
15. ~~**Check-in duration**~~: **landed** (0050), with straight-lining beside
    it. See _How the answers were given_.
16. ~~**Travel marker**~~: **landed** as a read-back of the timezone each
    check-in already carries. See _Where the time goes_.

### 10c. On the audit side, not the findings side

17. ~~**Suspiciously constant answers**~~: **landed**, for every measure in
    every slot, on the record view. See _The same answer, day after day_.
18. ~~**An instrument-change ledger**~~: **landed**, read back on screen and
    exported (schema 5). See _Two versions of a question_.
19. ~~**A per-occurrence export**~~: **landed** (schema 4), with the
    notebook that reads it. See _The question the logging was for_.

### 10d. Ideas to refuse, recorded so they stay refused

20. **"You usually log after a missed day"** and anything else of the
    lag-one-of-the-same-variable shape. It looks like one variable and it is a
    relationship, with autocorrelation doing most of the work. Notebook only.
21. **A streak-health or consistency score.** A composite by another name. §3.
22. **A nudge from a gap.** Every gap sentence is one edit away from "log a
    check-in on Tuesday", which is why that edit is held out by a test rather
    than by care.
