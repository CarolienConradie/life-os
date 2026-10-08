"""Are the days with nothing recorded the hard ones?

The study brief asserts that they are, and every adherence figure in the app
quietly depends on the answer. This module is how the claim gets tested rather
than repeated.

The difficulty is built in: on an unrecorded day the thing in question — how
the day felt — is exactly what was not recorded. Missing-not-at-random cannot
be tested directly from the data it hides. What *can* be tested is an
observable consequence of it:

    mood carries over from one day to the next, so if blank days are hard,
    the recorded day just before a blank one should look worse than a
    recorded day before another recorded one.

That inference only works if mood really does carry over, so the lag-1
autocorrelation is reported alongside every contrast. Near zero, the contrast
has no power and a null result means nothing — it is reported that way, not
as "no evidence of a problem".

Methodology, stated once:

* **Within-person.** Every function takes one subject's rows; the notebook
  loops ``by_subject``. Pooling two people mixes within- and between-person
  variation and can reverse a sign.
* **Intervals, not p-values.** A difference and the range the data supports.
* **Moving-block bootstrap** for those intervals, because consecutive days are
  correlated and an ordinary bootstrap — which resamples days as if they were
  independent — makes the interval too narrow. Blocks of a week keep each
  day's neighbours with it.
* **One primary question, declared before looking:** morning mood on the day
  before a gap, against the day before a recorded day. Everything else in the
  notebook is labelled exploratory.
* **Refusal over thin estimates.** Below the minimums here a function returns
  its reason instead of a number.

numpy and pandas only, on purpose: nothing here needs more, and each
dependency is another place the arithmetic can be somebody else's.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

#: The fewest days in each group before a contrast is attempted.
MIN_GROUP = 8
#: The fewest gaps before "days before a gap" means anything.
MIN_GAPS = 5
#: Block length for the moving-block bootstrap, in days. A week keeps the
#: day-of-week structure inside a block as well as the carry-over.
BLOCK_DAYS = 7
#: Resamples. Enough for a stable 95% interval; the RNG is seeded so a rerun
#: gives the same interval rather than a slightly different one.
RESAMPLES = 2000

DAY_KINDS = ("recorded", "closed", "absent", "silent", "unknown")


def classify_days(frame: pd.DataFrame) -> pd.Series:
    """What each day is, as far as the record can say.

    * ``recorded`` — anything answered: a morning or evening check-in, or a
      mood check-in.
    * ``closed`` — nothing answered, and the person later recorded that there
      was nothing to log. An answer, not a gap.
    * ``absent`` — nothing answered, and the app was not opened at all.
    * ``silent`` — nothing answered, the app was opened, nothing said.
    * ``unknown`` — nothing answered, before the open log began: no way to
      tell absent from silent.
    """

    def has(column: str) -> pd.Series:
        if column not in frame:
            return pd.Series(False, index=frame.index)
        return frame[column].fillna(0) > 0

    recorded = (
        has("morning_state_coverage") | has("evening_state_coverage") | has("mood_checkin_count")
    )
    closed = (
        frame["day_closed"].fillna(False).astype(bool)
        if "day_closed" in frame
        else pd.Series(False, index=frame.index)
    )
    opened = frame["app_opened"] if "app_opened" in frame else pd.Series(pd.NA, index=frame.index)

    kinds = pd.Series("unknown", index=frame.index, dtype="object")
    kinds[opened.eq(True).fillna(False).astype(bool)] = "silent"
    kinds[opened.eq(False).fillna(False).astype(bool)] = "absent"
    kinds[closed] = "closed"
    kinds[recorded] = "recorded"
    return kinds


def lag1(values: pd.Series, dates: pd.Series) -> float | None:
    """Lag-1 autocorrelation over genuinely consecutive calendar days.

    Pairs are made on the calendar, not by position: Monday and Thursday are not
    neighbours because the two days between them are blank. None below six
    adjacent pairs.
    """
    series = pd.Series(values.to_numpy(), index=pd.to_datetime(dates)).dropna()
    nxt = series.reindex(series.index + pd.Timedelta(days=1))
    pairs = pd.DataFrame({"x": series.to_numpy(), "y": nxt.to_numpy()}).dropna()
    if len(pairs) < 6:
        return None
    centred = series - series.mean()
    denominator = float((centred**2).mean())
    if denominator == 0:
        return None
    numerator = float(((pairs["x"] - series.mean()) * (pairs["y"] - series.mean())).mean())
    return numerator / denominator


@dataclass(frozen=True)
class Contrast:
    """A difference between two groups of days, with the interval behind it."""

    measure: str
    #: Mean of the group the question is about, minus the comparison group's.
    difference: float | None
    low: float | None
    high: float | None
    n_before_gap: int
    n_before_recorded: int
    gaps: int
    autocorrelation: float | None
    #: Why no number was given, when none was.
    refused: str | None = None

    def sentence(self) -> str:
        if self.refused:
            return f"{self.measure}: not estimated — {self.refused}"
        rho = (
            f"day-to-day carry-over rho = {self.autocorrelation:.2f}"
            if self.autocorrelation is not None
            else "carry-over not estimable"
        )
        return (
            f"{self.measure}: the day before a gap averaged {self.difference:+.2f} against the day "
            f"before a recorded day (95% block-bootstrap interval {self.low:+.2f} to "
            f"{self.high:+.2f}; {self.n_before_gap} vs {self.n_before_recorded} days, "
            f"{self.gaps} gaps; {rho})."
        )


def _block_bootstrap(
    values: np.ndarray,
    groups: np.ndarray,
    rng: np.random.Generator,
) -> np.ndarray:
    """Moving-block bootstrap of the difference in group means.

    Days are kept in calendar order and resampled in overlapping blocks of a
    week, so each resampled series keeps the carry-over the original had.
    """
    n = len(values)
    block = min(BLOCK_DAYS, n)
    starts = np.arange(n - block + 1)
    blocks_needed = int(np.ceil(n / block))
    out = np.empty(RESAMPLES)
    for r in range(RESAMPLES):
        picks = rng.choice(starts, size=blocks_needed, replace=True)
        idx = np.concatenate([np.arange(s, s + block) for s in picks])[:n]
        v, g = values[idx], groups[idx]
        a, b = v[g == 1], v[g == 0]
        out[r] = a.mean() - b.mean() if len(a) and len(b) else np.nan
    return out


def before_gap_contrast(
    frame: pd.DataFrame, measure: str = "morning_mood", seed: int = 7
) -> Contrast:
    """The primary question: is the day before a gap worse than the day before a recorded day?

    A "gap" is a day classified ``absent``, ``silent`` or ``unknown`` — not
    ``closed``, which is an answer. Only recorded days with a recorded value of
    ``measure`` and a known next day are compared.
    """
    days = frame.sort_values("date").reset_index(drop=True)
    kinds = classify_days(days)
    dates = pd.to_datetime(days["date"])
    next_kind = (
        pd.Series(kinds.to_numpy(), index=dates).reindex(dates + pd.Timedelta(days=1)).to_numpy()
    )

    value = days[measure] if measure in days else pd.Series(np.nan, index=days.index)
    usable = kinds.eq("recorded").to_numpy() & value.notna().to_numpy() & pd.notna(next_kind)
    before_gap = usable & np.isin(next_kind, ["absent", "silent", "unknown"])
    before_recorded = usable & (next_kind == "recorded")
    gaps = int(kinds.isin(["absent", "silent", "unknown"]).sum())
    rho = lag1(value, days["date"])

    base = dict(
        measure=measure,
        n_before_gap=int(before_gap.sum()),
        n_before_recorded=int(before_recorded.sum()),
        gaps=gaps,
        autocorrelation=rho,
    )
    if gaps < MIN_GAPS:
        return Contrast(
            difference=None, low=None, high=None, refused=f"{gaps} gaps, needs {MIN_GAPS}", **base
        )
    if base["n_before_gap"] < MIN_GROUP or base["n_before_recorded"] < MIN_GROUP:
        return Contrast(
            difference=None,
            low=None,
            high=None,
            refused=(
                f"{base['n_before_gap']} days before a gap and {base['n_before_recorded']} "
                f"before a recorded day; each needs {MIN_GROUP}"
            ),
            **base,
        )

    # Resample the whole calendar-ordered sequence, not just the compared days,
    # so a block of a week is a week of the person's life and neighbours stay
    # neighbours. Days in neither group ride along and are ignored (-1).
    values = value.to_numpy().astype(float)
    groups = np.where(before_gap, 1, np.where(before_recorded, 0, -1))
    difference = float(values[groups == 1].mean() - values[groups == 0].mean())
    draws = _block_bootstrap(values, groups, np.random.default_rng(seed))
    low, high = np.nanpercentile(draws, [2.5, 97.5])
    return Contrast(difference=difference, low=float(low), high=float(high), **base)


def day_kinds(frame: pd.DataFrame) -> pd.DataFrame:
    """How many days of each kind, and their share — the shape of the blanks."""
    kinds = classify_days(frame)
    counts = kinds.value_counts().reindex(DAY_KINDS, fill_value=0)
    return pd.DataFrame({"days": counts, "share": (counts / max(len(kinds), 1)).round(3)})


# ── The occurrence table ─────────────────────────────────────────────────────


def wilson(k: int, n: int, z: float = 1.959964) -> tuple[float, float]:
    """Wilson score interval — the same one the app uses (estimate.ts)."""
    if n <= 0:
        return (0.0, 1.0)
    p = k / n
    denominator = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denominator
    spread = (z / denominator) * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (max(0.0, float(centre - spread)), min(1.0, float(centre + spread)))


def silence_by_presence(occurrences: pd.DataFrame) -> pd.DataFrame:
    """Silent occurrences, split by whether the app was opened that day.

    The distinction the app-day log was built for: a habit missed while the app
    was open is a missed *habit*; one missed on a day the app was never opened
    may be a missed *log*. Day periods only, and only from the day the open log
    began. Descriptive — a rate per group with its Wilson interval, no test.

    Occurrences are not independent (one habit's consecutive days correlate, as
    do several habits on one day), so read the intervals as optimistic.
    """
    occ = occurrences[(occurrences["period"] == "day") & occurrences["app_opened"].notna()]
    rows = []
    for opened, group in occ.groupby(occ["app_opened"].astype(bool)):
        silent = int((group["outcome"] == "silent").sum())
        low, high = wilson(silent, len(group))
        rows.append(
            {
                "app_opened": bool(opened),
                "occurrences": len(group),
                "silent": silent,
                "share": round(silent / len(group), 3) if len(group) else np.nan,
                "low": round(low, 3),
                "high": round(high, 3),
            }
        )
    return pd.DataFrame(rows)


def back_dating(occurrences: pd.DataFrame) -> dict[str, float | int | None]:
    """How many logged occurrences were ticked on the day they are for.

    Only where it is known (``logged_same_day`` not null — after completion
    timing began). A back-dated tick carries no time of day, so this is also
    the share of the record that time-of-day findings cannot see.
    """
    known = occurrences["logged_same_day"].dropna()
    if known.empty:
        return {"known": 0, "same_day": None, "low": None, "high": None}
    same = int(known.astype(bool).sum())
    low, high = (float(x) for x in wilson(same, len(known)))
    return {
        "known": len(known),
        "same_day": round(same / len(known), 3),
        "low": round(low, 3),
        "high": round(high, 3),
    }
