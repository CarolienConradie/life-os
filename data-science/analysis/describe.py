"""Descriptive statistics for the baseline phase.

Deliberately descriptive only. The baseline question is "what does my normal
actually look like", and it is answered with counts, spread and pictures.

There is no correlation helper here, and that is a decision rather than an
omission. On a fortnight of daily self-report, correlations are computed on
autocorrelated series with heavy missingness and, at two subjects, no
between-person degrees of freedom worth the name. They would produce numbers
that look like findings. :func:`lagged_pairs` exists for when there is enough
data to look at ``X today -> Y tomorrow``, and it deliberately returns the
aligned pairs rather than a coefficient, so whatever gets computed is computed
knowingly.
"""

from __future__ import annotations

import pandas as pd

from .loader import (
    EVENING_STATE,
    INVERSE_VARIABLES,
    MORNING_STATE,
    RATE_COLUMNS,
    Export,
)

#: Below this many observations, a mean is an anecdote with a decimal point.
MIN_USEFUL_N = 7


def coverage(frame: pd.DataFrame, columns: list[str] | None = None) -> pd.DataFrame:
    """How complete each column is — read this before reading anything else.

    ``longest_gap`` is reported next to ``pct`` because they say different
    things: 50% scattered across a fortnight is a usable series, while the same
    50% as one solid week of silence is two short series with a hole between.
    """
    columns = columns or [*MORNING_STATE, *EVENING_STATE, *RATE_COLUMNS]
    columns = [c for c in columns if c in frame]

    rows = []
    for col in columns:
        series = frame[col]
        missing = series.isna()
        # Longest run of consecutive missing days.
        groups = (~missing).cumsum()[missing]
        longest_gap = int(groups.value_counts().max()) if missing.any() else 0
        rows.append(
            {
                "variable": col,
                "n": int(series.notna().sum()),
                "days": len(series),
                "pct": round(100 * series.notna().mean(), 1) if len(series) else 0.0,
                "longest_gap": longest_gap,
            }
        )
    return pd.DataFrame(rows).set_index("variable")


def describe(frame: pd.DataFrame, columns: list[str] | None = None) -> pd.DataFrame:
    """Mean, SD, median, range and IQR — with ``n`` beside every row.

    ``n`` is first on purpose. A mean of 6.4 from four days and one from forty
    are indistinguishable once the count is dropped, and only one of them
    describes anything.
    """
    columns = columns or [*MORNING_STATE, *EVENING_STATE, *RATE_COLUMNS]
    columns = [c for c in columns if c in frame]

    rows = []
    for col in columns:
        s = frame[col].dropna()
        rows.append(
            {
                "variable": col,
                "n": len(s),
                # Sample SD (ddof=1): these are a sample of days, not every day
                # that will ever exist. NaN at n=1 — one observation has unknown
                # spread, not zero spread.
                "mean": round(s.mean(), 2) if len(s) else float("nan"),
                "sd": round(s.std(ddof=1), 2) if len(s) > 1 else float("nan"),
                "median": s.median() if len(s) else float("nan"),
                "min": s.min() if len(s) else float("nan"),
                "max": s.max() if len(s) else float("nan"),
                "iqr": (
                    round(s.quantile(0.75) - s.quantile(0.25), 2)
                    if len(s) >= 4
                    else float("nan")
                ),
                "inverse": col in INVERSE_VARIABLES,
                "thin": len(s) < MIN_USEFUL_N,
            }
        )
    return pd.DataFrame(rows).set_index("variable")


def rolling(frame: pd.DataFrame, column: str, window: int = 7) -> pd.Series:
    """Trailing rolling mean, null until the window is genuinely full.

    ``min_periods`` is half the window rather than 1: averaging one or two
    points makes the start of a line noisier than the rest while looking
    equally confident, which is how a chart invents a trend.
    """
    return frame[column].rolling(window, min_periods=max(2, window // 2)).mean()


def day_of_week_profile(frame: pd.DataFrame, column: str) -> pd.DataFrame:
    """Mean and n by weekday.

    Day-of-week is the one seasonal structure a two-week baseline can actually
    speak to, and it is worth knowing before reading any trend: a dip that is
    really "Mondays" should not be mistaken for a decline.
    """
    names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    out = (
        frame.dropna(subset=[column])
        .groupby("day_of_week")[column]
        .agg(["mean", "count"])
        .rename(columns={"count": "n"})
    )
    out.index = [names[int(i)] for i in out.index]
    out["mean"] = out["mean"].round(2)
    return out


def lagged_pairs(frame: pd.DataFrame, x: str, y: str, lag: int = 1) -> pd.DataFrame:
    """Align ``x`` on day *t* with ``y`` on day *t+lag*, dropping broken pairs.

    Returns the pairs, not a statistic. Two reasons.

    First, a pair is only valid when the two days are genuinely consecutive —
    a gap in the diary would otherwise silently pair Monday with Thursday. This
    checks the actual dates.

    Second, whatever you compute from these should be chosen deliberately and
    reported with ``n``. "X preceded Y" is the strongest claim this design
    supports; it is not evidence that X caused Y.
    """
    # Built column by column rather than by selecting [date, x, y]: when x == y
    # — mood today against mood tomorrow, the autocorrelation case — that
    # selection yields a duplicated column and every later lookup returns a
    # DataFrame instead of a Series.
    work = pd.DataFrame(
        {
            "date": frame["date"],
            "x": frame[x],
            "y": frame[y],
        }
    ).sort_values("date")

    work["y_next"] = work["y"].shift(-lag)
    work["date_next"] = work["date"].shift(-lag)
    # Only keep rows whose follow-up day really is `lag` days later; a gap in
    # the diary would otherwise pair Monday with Thursday and call it "next day".
    work = work[work["date_next"] == work["date"] + pd.Timedelta(days=lag)]

    out = work.dropna(subset=["x", "y_next"])[["date", "x", "y_next"]]
    return out.rename(columns={"x": f"{x}_t", "y_next": f"{y}_t+{lag}"}).reset_index(drop=True)


def baseline_report(export: Export) -> None:
    """Print the one-screen summary: who, how long, how complete.

    Intentionally prints no values — coverage decides whether any value is worth
    reading, so it comes first and alone.
    """
    frame = export.frame
    print("LifeOS baseline — coverage report")
    print("=" * 60)
    if export.generated_at:
        print(f"exported {export.generated_at}")
    subjects = export.subjects or ["(unknown)"]
    print(f"subjects: {len(subjects)}")

    for subject in subjects:
        sub = frame if "subject_id" not in frame else frame[frame["subject_id"] == subject]
        dated = sub.dropna(subset=["date"])
        if dated.empty:
            print(f"\n{subject}: no dated rows")
            continue
        span = (dated["date"].max() - dated["date"].min()).days + 1
        morning_col, evening_col = "morning_state_coverage", "evening_state_coverage"
        morning_n = int(sub[morning_col].gt(0).sum()) if morning_col in sub else 0
        evening_n = int(sub[evening_col].gt(0).sum()) if evening_col in sub else 0
        print(f"\n{subject}")
        print(f"  {dated['date'].min().date()} -> {dated['date'].max().date()}  ({span} days)")
        print(f"  morning state check-ins: {morning_n}")
        print(f"  evening state check-ins: {evening_n}")
        if morning_n < MIN_USEFUL_N and evening_n < MIN_USEFUL_N:
            print("  -> too thin to describe yet; keep collecting.")
