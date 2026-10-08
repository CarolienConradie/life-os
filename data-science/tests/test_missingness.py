"""Tests for the missingness analysis.

Two kinds. The fixture tests check the functions read real exporter output the
way they claim to. The synthetic tests check the method: an effect planted in
generated data is found, and no effect is found where none was planted — which
is the only way to know an estimator works before trusting it on the real thing.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from analysis import (
    back_dating,
    before_gap_contrast,
    classify_days,
    day_kinds,
    load_json,
    silence_by_presence,
)
from analysis.missingness import lag1, wilson

JSON = Path(__file__).parent / "fixtures" / "sample-export.json"


def synthetic(days: int = 240, effect: float = 0.0, seed: int = 1) -> pd.DataFrame:
    """A daily mood series with carry-over, and gaps whose timing may depend on it.

    Mood is AR(1) with rho 0.6. Each day goes unrecorded with probability 0.15,
    raised by ``effect`` when the *previous* day's mood was low — the brief's
    claim, planted where it can be measured.
    """
    rng = np.random.default_rng(seed)
    mood = np.empty(days)
    mood[0] = 6.0
    for t in range(1, days):
        mood[t] = 6.0 + 0.6 * (mood[t - 1] - 6.0) + rng.normal(0, 1.0)
    missing = np.zeros(days, dtype=bool)
    for t in range(1, days):
        p = 0.15 + (effect if mood[t - 1] < 5.5 else 0.0)
        missing[t] = rng.random() < p
    dates = pd.date_range("2026-01-01", periods=days, freq="D")
    return pd.DataFrame(
        {
            "date": dates,
            "morning_mood": np.where(missing, np.nan, np.round(mood, 1)),
            "morning_state_coverage": np.where(missing, 0, 8),
            "evening_state_coverage": np.where(missing, 0, 8),
            "mood_checkin_count": 0,
            "app_opened": pd.array([pd.NA] * days, dtype="boolean"),
            "day_closed": False,
        }
    )


def test_finds_a_planted_effect():
    # Low days are followed by a gap far more often: the day before a gap
    # should look clearly worse, and the interval should exclude zero.
    c = before_gap_contrast(synthetic(effect=0.45), seed=3)
    assert c.refused is None
    assert c.difference < 0
    assert c.high < 0


def test_finds_nothing_where_nothing_was_planted():
    c = before_gap_contrast(synthetic(effect=0.0, seed=2), seed=3)
    assert c.refused is None
    assert c.low < 0 < c.high


def test_reports_the_carry_over_it_depends_on():
    c = before_gap_contrast(synthetic(effect=0.0, seed=2), seed=3)
    assert 0.4 < c.autocorrelation < 0.8


def test_is_reproducible():
    frame = synthetic(effect=0.3)
    assert before_gap_contrast(frame, seed=5) == before_gap_contrast(frame, seed=5)


def test_refuses_on_a_thin_record():
    c = before_gap_contrast(load_json(JSON).frame)
    assert c.difference is None
    assert c.refused
    assert "not estimated" in c.sentence()


def test_lag1_pairs_on_the_calendar():
    # Every other day: no adjacent pairs, so no autocorrelation to report.
    dates = pd.Series(pd.date_range("2026-01-01", periods=20, freq="2D"))
    assert lag1(pd.Series(np.arange(20.0)), dates) is None


def test_classifies_the_fixture_days():
    frame = load_json(JSON).frame
    kinds = classify_days(frame).tolist()
    # Day 12 of the fixture: nothing recorded in the evening, but the morning
    # was, so it is a recorded day. Everything else is recorded too.
    assert set(kinds) <= {"recorded", "closed", "absent", "silent", "unknown"}
    assert kinds.count("recorded") == 14
    table = day_kinds(frame)
    assert int(table["days"].sum()) == 14


def test_a_closed_day_is_an_answer_not_a_gap():
    frame = pd.DataFrame(
        {
            "date": pd.date_range("2026-01-01", periods=4),
            "morning_state_coverage": [8, 0, 0, 0],
            "evening_state_coverage": [0, 0, 0, 0],
            "mood_checkin_count": [0, 0, 0, 0],
            "app_opened": pd.array([True, True, False, pd.NA], dtype="boolean"),
            "day_closed": [False, True, False, False],
        }
    )
    assert classify_days(frame).tolist() == ["recorded", "closed", "absent", "unknown"]


def test_silence_is_split_by_whether_the_app_was_open():
    occ = load_json(JSON).occurrences
    table = silence_by_presence(occ)
    assert set(table["app_opened"]) == {True, False}
    # The fixture's one unopened day holds a silent walk and a partial water.
    unopened = table[~table["app_opened"]].iloc[0]
    assert unopened["occurrences"] == 2 and unopened["silent"] == 1


def test_back_dating_counts_only_what_is_known():
    result = back_dating(load_json(JSON).occurrences)
    # Eight occurrences with a completion after timing began — the partial
    # water day counts, it was ticked — and one of them was ticked later.
    assert result["known"] == 8
    assert result["same_day"] == round(7 / 8, 3)


def test_wilson_matches_the_app():
    low, high = wilson(9, 29)
    assert round(low, 3) == 0.173 and round(high, 3) == 0.492
