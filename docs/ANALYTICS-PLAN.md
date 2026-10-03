# Analytics — a plan

How the app moves from "here is what you recorded" to "here is what you tend to
do", without becoming the thing the research brief was written to prevent.

Companion to [RESEARCH-AUDIT.md](./RESEARCH-AUDIT.md). That document covers the
dataset; this one covers what the app is allowed to say about it.

> **Status (2026-09-21).** Three things this plan refers to no longer exist,
> and it is left as written rather than quietly edited:
>
> - `src/utils/insights.ts` and `WeeklyReviewScreen` (§4) are gone. The engine
>   described there was removed, not reformed; what ships is the gated findings
>   in `src/utils/analytics/`.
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
  cards and the check-in history strip — that strip is one cell per day and its
  action is "go fill in Tuesday", which is log grain and a log action. Coverage
  as an _audit_ of the dataset already lives on Baseline.
- **Baseline does not change.** It stays deliberately dumb: coverage,
  distributions, per-variable descriptives, no findings, no comparisons. It is
  the page that says whether anything else on this list is safe to read.
- **Analytics becomes the only place a "finding" appears.**

---

## 2. The evidence gate

Every finding declares, in code, the sample it needs. Below that threshold the
card renders as _"needs 9 more days"_ — visible, not hidden. Seeing the wait is
part of the instrument.

Proposed thresholds. These are judgement calls, but they are _stated_ judgement
calls, and they live in one constant table rather than scattered through the
computation:

| Finding shape                        | Gate                                     |
| ------------------------------------ | ---------------------------------------- |
| Mean of one variable                 | n ≥ 5 observations                       |
| Spread (SD) of one variable          | n ≥ 8                                    |
| IQR / quartiles                      | n ≥ 12                                   |
| A point on the time-of-day arc       | n ≥ 6 in that 2-hour bucket              |
| "Your low point is usually around X" | n ≥ 20 total, and the winning bucket ≥ 6 |
| Day-of-week profile chart            | n ≥ 4 per weekday                        |
| "Your lowest weekday is X"           | n ≥ 6 per weekday (≈ 6 weeks)            |
| Weekend vs weekday split             | n ≥ 10 per side                          |
| Habit adherence rate                 | ≥ 10 scheduled occurrences               |
| Routine run rate                     | ≥ 10 scheduled days                      |
| Routine start time vs plan           | ≥ 8 days with both plan and start known  |
| Routine finish rate                  | ≥ 6 days it began                        |
| Routine stopping point               | ≥ 6 unfinished runs                      |
| Task latency                         | ≥ 15 completed dated tasks               |
| Cycle-phase means                    | ≥ 2 complete cycles, ≥ 3 days per phase  |
| **Any two-variable relationship**    | **Not on the phone. Python only.**       |

### Why relationships are barred from the app

Not squeamishness — three specific defects, all of which the current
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
   days" — not "you skip this a lot".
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
the finished sentences — the ones printed on the page, with anything the user
wrote in them (a routine's name, a step's title) replaced by a neutral phrase —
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
finding by another — and none of those looks wrong on the page. So every
paragraph is checked before it is shown (`utils/analytics/phrasing.ts`):

1. no figure that was not in the source (omitting is fine, introducing is not);
2. no recommendation, nudge, target or grade — rule 3 above;
3. no causal or relational language — rule 4 above;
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
**off by default and opt-in** — it is the only thing in the app that sends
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
`computeInsights` — separately, since it owns a whole screen.

---

## 5. Phases

### Phase A — Move, and stop the bleeding

No new findings. Establish the split and remove the unsafe ones.

- Move the mood line chart from History into Analytics. History keeps the day
  log and the check-in history strip.
- Retire `computeInsights` and its two render sites.
- Add `src/utils/analytics/gate.ts`: the threshold table from §2, plus a
  `Finding` type that cannot be constructed without an `n` and a `gate`.
- Add `<FindingCard>`: renders either the finding or "needs N more".

Ships something honest on day one and removes the worst claim in the app.

### Phase B — Time of day

The richest untapped axis, and it needs no new logging: state rows carry
`recordedAt`, check-ins carry `timestamp`, task logs carry `completedAt`.

- **The typical arc** — `buildDayShape` already computes this and only Baseline
  draws it. Give Analytics a version with the day-shape and the arc's shape
  named in words ("your energy usually sits lowest between 14:00 and 16:00").
- **Morning → evening drift**, per measure. `slotDeltas` exists and nothing
  renders it. "On 14 of 21 days with both ends recorded, mood was higher in the
  evening."
- **Within-day spread** — which measure swings most inside a single day.
- **When you actually check in.** If check-ins cluster at 21:00 then "during the
  day" is a fiction, and the instrument should say so rather than imply
  coverage it does not have.
- **When you finish tasks**, from `completedAt`.

### Phase C — Behaviour and missingness

No self-report involved, so these become trustworthy fastest.

- **Habit adherence**: scheduled vs done per habit, and the weekday it most
  often lapses on.
- **Excused vs owned skips.** You record `keepStreak` and nothing reads it back.
- **Task latency**: typical days-past-due before completion, by priority and
  category.
- **Ritual skip pattern**: which ritual, and whether skips come singly or in
  runs.
- **Coverage decay**: is the logging rate falling? This one belongs on Baseline
  too — if it is falling, nothing else on this page is readable.

Missingness is the category nobody builds and it is genuinely informative here:
the brief already establishes that skipped days are disproportionately the hard
ones, which makes a skip a measurement rather than a hole.

### Phase D — Context

- **Cycle phase against energy, mood, sleep quality.** Probably the highest-value
  structure in this dataset, and it needs 2–3 full cycles before it says
  anything. Which is an argument for showing the _card_ early with the wait
  stated, so the countdown is visible rather than the feature being absent.
- **Medication adherence** against nothing at all, at first — just the
  adherence series.

Phase D is where the temptation to relate two variables becomes strongest. The
rule holds: the app shows each series and its coverage; the notebook does the
relating.

---

## 6. Blocked without new logging

Two ideas worth having, that the current schema cannot answer:

- **Habit time-of-day.** `completedDates` is a multiset of _dates_. There is no
  completion timestamp, so "you usually do this habit in the morning" is not
  computable. Needs a `completed_at` on the completion record — a schema change,
  and it only starts collecting from the day it ships.
- **Routine step drop-off.** `completedStepIds` / `skippedStepIds` reset daily
  and are never logged historically, so "routines usually die at step 4" cannot
  be computed retrospectively. Needs a routine step log.
- **Routine start time.** `started_at` holds today's and is cleared at midnight,
  so "planned for 07:00, usually begins at 07:30" is not computable. Needs a
  per-day start log — and one that captures the _planned_ time as it stood at
  the time of the run, since editing a routine's steps would otherwise rewrite
  what last month's mornings were measured against.
- **Substitution.** Running one routine instead of another left no trace at all,
  so a person who always runs _something_ was indistinguishable from one who
  runs nothing. Needs a swap log.

Both are worth doing _early_ precisely because they are only forward-filling —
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

Migration `0043_completion_logs.sql` — `habits.completion_log` and
`routines.step_log`. Both only fill forward, so they shipped ahead of the
analysis that will read them. `src/utils/completionLog.ts` owns the shape; the
two refusals it encodes (no time on a back-dated completion; a whole-routine
skip records no step decisions) are pinned by tests.

### Phase A

**A discovery that changed the shape of the phase.** `Analytics` turned out to
be a _retired route_ — the screen compiled but was never registered, so
`computeInsights` was not reachable in the shipped app at all. "Move the chart
into Analytics" therefore meant building the screen, not editing it.

- `AnalyticsScreen` rewritten and registered as a live route, reachable from
  Profile alongside the baseline dashboard. Its previous contents — the life
  alignment score, the insight list, the mood-vs-productivity overlay — were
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
- `utils/analytics/gate.ts` — the §2 threshold table, and a `finding()` that
  takes its claim as a thunk and only invokes it once the gate passes. A
  below-threshold statement is unreachable rather than merely unshown.
- `FindingCard` renders a finding or its wait, always with the n, never with
  verdict styling.

The Findings section is deliberately empty, and says so. Phase B fills it.

### Phase C — Routines (partial)

Migration `0045_routine_start_and_swap_log.sql` — `routines.start_log` and
`routines.swap_log`, both forward-filling only, shipped for the same reason 0043
was: every week without them is a week of data that will never exist.

The swap log was a behaviour change before it was an analysis one. Picking "run
the short one instead" used to open the other routine's player and change
nothing else — the original stayed in the day's plan as though it were waiting,
the routine actually run never appeared in the day, and by morning nothing
recorded that either thing had happened. A substitution is now written down as
one: the original stands down as **replaced**, the substitute takes over its
slot (inheriting its planned time), and the plan shows both.

`replaced` is kept distinct from `skipped` everywhere — in the store, the
timeline, and every count. Folding them together would make someone who always
runs something look identical to someone who runs nothing, which is the single
most misleading thing this roll-up could do.

`utils/analytics/routines.ts` is the computation: a day-by-day roll-up per
routine, then five gated findings on top of it — run rate, start time against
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
never as a rate — which is the thing that would have needed one.

Still open from Phase C: excused vs owned habit skips, ritual skip patterns, and
coverage decay.

### Pointing at the gap (§2, §3)

A gate that says only "needs 4 more" is honest and blunt: it states the size of
the wait and nothing about where it is. A finding may now also describe **the
shape of the hole** — `gap` on a `FindingSpec`, rendered under the wait.

`gap` is the exact mirror of `statement`: that one is invoked only once the gate
passes, this one only while it has not. A finding can therefore never describe a
gap it does not have, and never carry a caveat about a claim it is already
making. Both halves are unreachable rather than merely unshown.

**No threshold moved.** This is not §8's "gates get loosened" — nothing appears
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
  them when several are tied — naming one of two is a true sentence that leaves
  out half the reason the claim is waiting.
- **Task latency** says how many completed tasks had no due date. That is almost
  always what the wait is made of, and "needs 4 more" otherwise invites the
  reasonable but wrong conclusion that the app is not seeing the work.
- **Morning → evening drift** says how many days have one end recorded and not
  the other, because a half-recorded day contributes nothing.

Findings whose gap is just "fewer observations than the gate" say nothing extra.
An empty gap is better than a sentence restating the shortfall in longer words.

### Phrasing (§3a)

`supabase/functions/phrase-findings` — a Deno edge function holding the Gemini
key in function secrets. The app is a static PWA, so a provider key in the
bundle is a key on the internet; the Supabase anon key is safe there only
because row-level security makes it so, and no such property exists for this
one. The function requires a signed-in user, or it is an open proxy anyone who
finds the URL can bill.

`utils/analytics/phrasing.ts` holds the instruction and the verifier side by
side, on purpose: the prompt is a request and the verifier is the guarantee, and
keeping them in one file makes it hard to change one without looking at the
other. The verifier also runs on the client as well as in the function — the
function is a deploy target that can drift, and the last check before anything
reaches a screen belongs on the device that owns the screen.

Not deployed means not available: `phraseFindings` returns `unavailable`, the
card renders nothing, and Analytics is exactly what it was before.
