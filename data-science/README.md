# LifeOS · research analysis

The app collects. This analyses. Nothing here writes back to LifeOS, and nothing
here runs on your phone — none of it is in the React Native bundle.

```
data-science/
├── analysis/     importable helpers: loader.py, describe.py, missingness.py
├── notebooks/    01_baseline_descriptives.ipynb, 02_missingness.ipynb
├── exports/      drop your export here (git-ignored — see Privacy)
└── tests/        run against fixtures the app actually produced
```

## Setup

```bash
cd data-science
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
jupyter lab
```

## Getting data out of LifeOS

**Settings → Data → Research dataset · JSON**, then drop the file into
`exports/`.

Prefer JSON over CSV. Both carry the same rows, but the JSON envelope also
carries the schema version and the caveat list — what the data does not support
travels with the data, instead of living only in someone's memory.

```python
from analysis import load_all, baseline_report

export = load_all('../exports')
export.show_caveats()     # read once, properly
baseline_report(export)   # who, how long, how complete
```

A JSON export (schema 4) carries a second table, `export.occurrences`: one row
per scheduled habit occurrence, with its outcome — logged, partial, excused,
owned or silent — and whether the app was opened that day. It is built by the
same rules the app counts by, so the notebook and the screen cannot disagree
about a denominator. CSV exports carry the day table only.

Since schema 5 it also carries `export.instrument_changes`: every dated change
to what the check-ins ask — a question reworded, a scale changed, a slot added —
one row per affected question, with the old wording. A series that crosses one
of those dates joins two versions of a question. Split it there before
comparing either side, or say why pooling is defensible:

```python
changes = export.instrument_changes
changes[(changes["slot"] == "morning") & (changes["measure"] == "energy")]
```

`02_missingness.ipynb` asks whether the blank days are the hard ones. Its
primary question is declared at the top, before any data is read, and its
intervals come from a moving-block bootstrap because consecutive days are not
independent. It refuses rather than estimates until there are enough gaps —
the app-open log began in October 2026, so give it a few months.

## Two subjects

This study has two participants. That is not a detail — it changes what the
analysis is allowed to do.

Each person exports their **own** file from their **own** device. Row-level
security scopes every table by account and the dataset is built client-side from
the signed-in account's stores, so an export can only ever contain the
exporter's own rows. `load_all` stacks the files; it never merges them, and
every row stays tagged with `subject_id`.

**Analyse within-person first, compare afterwards.** Pooling both people's daily
rows into one regression mixes within-person and between-person variation and
can reverse the sign of a relationship — Simpson's paradox, and a fortnight of
household-correlated diary data is a good way to meet it. `by_subject()` is the
safe default:

```python
from analysis import by_subject, describe, MORNING_STATE

for subject, frame in by_subject(export):
    print(subject)
    display(describe(frame, MORNING_STATE))
```

Two further things a pooled model would get wrong at n=2: there are no
between-person degrees of freedom worth the name, and the two subjects share a
household — same events, same weather, same disrupted nights — so their days are
not independent observations of anything.

## Three ways to misread this data

**A blank is not a zero.** Empty CSV fields and JSON nulls mean _not recorded_.
`fillna(0)` turns "I didn't answer" into "I answered zero", which on a 1–10
scale is a real and very low value. The loader keeps them as `NaN`; keep them
that way.

**A null rate is not a 0% rate.** `habit_completion_rate` is null on a day with
no scheduled habits, because "nothing was due" is not "nothing was done".
Filling those drags every average down with days that had nothing to do.

**The state variables are not one construct.** They share a 1–10 scale and
nothing else. There is no wellbeing index here and there should not be one — a
single number invites optimising the number, which changes the behaviour being
measured before it has been described. Check
`morning_state_coverage` / `evening_state_coverage` too: a slot answered 2/8 is
not comparable to one answered 8/8.

## What this design can and cannot claim

It can say **"X preceded Y"**. `lagged_pairs` aligns X on day _t_ with Y on day
_t+1_ and drops any pair whose days are not genuinely consecutive, so a gap in
the diary cannot silently pair Monday with Thursday.

It cannot say **"X caused Y"**. That needs an intervention chosen in advance and
applied on some days and not others. Until then, "associated with" and
"preceded" are the honest verbs.

Two structural cautions that apply to everything here: consecutive days are
autocorrelated, so daily rows are not independent observations; and missingness
is not random — the days a ritual gets skipped are disproportionately the hard
ones, which is exactly why `morning_ritual_skipped` / `evening_ritual_skipped`
exist to separate a decision from an absence.

The evening "about today" items (`evening_self_trust`, `evening_agency`,
`evening_meaning`…) are same-day summaries of the day just lived. Regressing
them on that same day's behaviour is close to tautological — prefer them as
_outcomes of yesterday_.

## Provenance columns

| Column                                              | What it tells you                                                                                                                                                                                                                 |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `subject_id`                                        | Whose day this is. Group by it.                                                                                                                                                                                                   |
| `morning_state_coverage` / `evening_state_coverage` | How many questions were answered (of 8 / of 11).                                                                                                                                                                                  |
| `morning_entry_lag_days` / `evening_entry_lag_days` | How many days after the fact the entry was written. Non-zero for catch-up entries, up to 2.                                                                                                                                       |
| `*_state_source`                                    | `manual` is a live answer; anything else was moved or inferred.                                                                                                                                                                   |
| `legacy_wellness_*`                                 | The retired wellness check-in. **Do not analyse it** — inspection found ~two thirds of those rows sitting at one-tap defaults that cannot be told from real answers, over a handful of rows total. Present for completeness only. |

## Privacy

`exports/` is git-ignored, and so are notebook checkpoints. Keep it that way.
The repo being private is not a data-protection strategy — it is one access
change, one fork, or one collaborator away from being wrong, and this directory
holds two people's daily mood, anxiety, loneliness and sleep.

Notebook outputs embed the data they were run against, so a committed `.ipynb`
with outputs is an export in disguise. Clear them first:

```bash
jupyter nbconvert --clear-output --inplace notebooks/*.ipynb
```

Don't paste this data into hosted AI tools, and don't add an analytics
dependency that phones home.

## Tests

The fixtures in `tests/fixtures/` were generated by the TypeScript exporter, not
written by hand — a hand-written fixture only proves the loader agrees with
someone's idea of the format.

```bash
python tests/test_loader.py     # no pytest needed
python -m pytest                # or with it
```
