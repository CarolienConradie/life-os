"""Load a LifeOS research export into a typed pandas DataFrame.

The app collects; this analyses. Nothing here writes back to LifeOS.

The loader's real job is to stop the export's contract being lost in
translation. Three things go wrong silently if a notebook just calls
``pd.read_csv``:

1. **A blank becomes a zero.** Empty CSV fields mean "not recorded". Pandas
   reads them as ``NaN`` correctly, but a later ``.fillna(0)`` — the reflex —
   turns "I didn't answer" into "I answered zero", which is a real number on a
   1-10 scale.
2. **Booleans stop being booleans.** They export as 1/0 so the column stays
   numeric; without an explicit dtype they end up as float64 and quietly
   participate in means that should have been proportions.
3. **Two people get pooled.** ``subject_id`` exists because this study has two
   participants. Pooling their daily rows into one regression mixes
   within-person and between-person variation and can reverse the sign of a
   relationship. :func:`by_subject` is the safe default.
"""

from __future__ import annotations

import json
import warnings
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

#: The ``schema_version`` this loader was written against.
EXPECTED_SCHEMA_VERSION = 6

#: Older versions this loader still reads, and what the reader must know about
#: each. Every change since 2 has been additive, so an older file loads — with
#: the columns it never had simply absent, and the warning below.
OLDER_VERSIONS = {
    5: (
        "Schema 5 occurrences have no `period_end`, and their `period` is only "
        "'day' or 'week' (a weekly week ends six days after `period_start`)."
    ),
    4: (
        "Schema 4 has no `instrument_changes` table; Export.instrument_changes "
        "will be None. The questions changed on 2026-08-27 and 2026-09-01 "
        "(see the app's src/constants/instrumentChanges.ts): a series crossing "
        "either date joins two versions of a question."
    ),
    3: ("Schema 3 has no `occurrences` or `instrument_changes` table; both will be None."),
    2: (
        "Schema 2 predates the app-day columns (app_opened, first_open_at, "
        "day_closed) and check-in durations. An export taken before "
        "2026-10-07 may also file some midday check-ins as morning ones: the "
        "app misread the midday slot when syncing until then, so a day's "
        "morning_* values can be that day's midday answers. Re-export to get "
        "clean rows — the server copies were never wrong."
    ),
}

#: Columns that are 1/0 in the file but mean true/false.
BOOLEAN_COLUMNS = [
    "is_weekend",
    "gratitude_completed",
    "affirmations_completed",
    "intention_present",
    "reflection_completed",
    "exercise_completed",
    "meditation_completed",
    "breathwork_completed",
    "social_completed",
    "morning_ritual_skipped",
    "evening_ritual_skipped",
    # Schema 3. Nullable on purpose: app_opened is null before the open log
    # began, which is "nothing was watching", not "the app was shut".
    "app_opened",
    "day_closed",
]

#: Free-text / categorical columns that must not be coerced to numbers.
TEXT_COLUMNS = [
    "subject_id",
    "date",
    "timezone",
    "intention_lived",
    "context_kinds",
    "mood_first_at",
    "mood_last_at",
    "first_task_completed_at",
    "last_task_completed_at",
    "morning_state_recorded_at",
    "evening_state_recorded_at",
    "morning_state_source",
    "evening_state_source",
    # Schema 3. Shipped once without this line, and every value became NaN.
    "first_open_at",
]

#: The eight morning state variables, in questionnaire order.
MORNING_STATE = [
    "morning_mood",
    "morning_energy",
    "morning_stress",
    "morning_anxiety",
    "morning_motivation",
    "morning_sleep_quality",
    "morning_restedness",
    "morning_connection",
]

#: The eleven evening state variables, in questionnaire order.
EVENING_STATE = [
    "evening_mood",
    "evening_energy",
    "evening_stress",
    "evening_anxiety",
    "evening_loneliness",
    "evening_life_satisfaction",
    "evening_self_efficacy",
    "evening_self_trust",
    "evening_agency",
    "evening_meaning",
    "evening_connection",
]

#: Higher is the less desirable direction. Never silently reverse these — if an
#: analysis wants "everything points the same way", flip them explicitly and say
#: so in the write-up.
INVERSE_VARIABLES = {
    "morning_stress",
    "morning_anxiety",
    "evening_stress",
    "evening_anxiety",
    "evening_loneliness",
}

#: Rates are null when nothing was scheduled. A null rate is not a 0% rate.
RATE_COLUMNS = ["habit_completion_rate", "routine_completion_rate", "task_completion_rate"]


@dataclass(frozen=True)
class Export:
    """A loaded export: the rows, plus the metadata that qualifies them."""

    frame: pd.DataFrame
    schema_version: int | None = None
    generated_at: str | None = None
    #: The caveats the app attached. Printed by :meth:`show_caveats`.
    caveats: tuple[str, ...] = ()
    #: One row per scheduled habit occurrence (schema 4, JSON only), or None.
    occurrences: pd.DataFrame | None = None
    #: Every dated change to what the check-ins ask (schema 5, JSON only), one
    #: row per affected question, or None. Split a series at these dates.
    instrument_changes: pd.DataFrame | None = None

    @property
    def subjects(self) -> list[str]:
        if "subject_id" not in self.frame:
            return []
        return sorted(self.frame["subject_id"].dropna().unique().tolist())

    def show_caveats(self) -> None:
        """Print what the data does not support. Worth running before analysing."""
        if not self.caveats:
            print("No caveats travelled with this file (CSV exports carry none).")
            return
        for i, caveat in enumerate(self.caveats, 1):
            print(f"{i}. {caveat}\n")


def _coerce(frame: pd.DataFrame) -> pd.DataFrame:
    """Apply the export's contract to a raw frame."""
    out = frame.copy()

    if "date" in out:
        out["date"] = pd.to_datetime(out["date"], errors="coerce")

    for col in BOOLEAN_COLUMNS:
        if col in out:
            # Nullable boolean: a missing flag stays missing rather than
            # becoming False, which would be an assertion we cannot make.
            out[col] = out[col].astype("float").astype("boolean")

    # Everything not explicitly text or boolean is a measurement — unless
    # converting it would destroy values. `errors="coerce"` turns anything that
    # is not a number into NaN without a word, which is how a timestamp column
    # added to the export but not to TEXT_COLUMNS lost every value. A column
    # whose present values would not survive conversion is left as it came and
    # named in a warning: a loud wrong type beats a silent empty column.
    numeric = [c for c in out.columns if c not in TEXT_COLUMNS and c not in BOOLEAN_COLUMNS]
    for col in numeric:
        converted = pd.to_numeric(out[col], errors="coerce")
        lost = int((out[col].notna() & converted.isna()).sum())
        if lost:
            warnings.warn(
                f"Column {col!r} has {lost} value(s) that are not numbers. It was left as "
                "it came rather than turned into NaN — add it to TEXT_COLUMNS or "
                "BOOLEAN_COLUMNS in analysis/loader.py.",
                stacklevel=3,
            )
            continue
        out[col] = converted

    if "context_kinds" in out:
        # Semicolon-joined in the CSV so it survives as one field.
        out["context_kinds"] = (
            out["context_kinds"].fillna("").apply(lambda s: [k for k in str(s).split(";") if k])
        )

    if "date" in out:
        out = out.sort_values("date").reset_index(drop=True)
    return out


#: The occurrence table's columns that are categories or text.
OCCURRENCE_TEXT = [
    "subject_id",
    "habit_id",
    "habit_category",
    "cadence",
    "period",
    "outcome",
    "skip_reason",
    "first_logged_at",
]
#: Nullable flags. Null is "unknown" — before the measuring log began, or not
#: applicable to a week — and must never load as False.
OCCURRENCE_BOOLEAN = ["app_opened", "day_closed", "logged_same_day"]


def _coerce_occurrences(frame: pd.DataFrame) -> pd.DataFrame:
    """The occurrence table's contract: dates, nullable flags, counts."""
    out = frame.copy()
    for col in ("period_start", "period_end"):
        if col in out:
            out[col] = pd.to_datetime(out[col], errors="coerce")
    for col in OCCURRENCE_BOOLEAN:
        if col in out:
            out[col] = (
                out[col]
                .astype("object")
                .map(
                    lambda v: (
                        pd.NA if v is None or (isinstance(v, float) and pd.isna(v)) else bool(v)
                    )
                )
                .astype("boolean")
            )
    for col in ("day_of_week", "planned", "credited"):
        if col in out:
            out[col] = pd.to_numeric(out[col], errors="coerce").astype("Int64")
    unknown = [
        c
        for c in out.columns
        if c not in OCCURRENCE_TEXT
        and c not in OCCURRENCE_BOOLEAN
        and c not in ("period_start", "period_end", "day_of_week", "planned", "credited")
    ]
    if unknown:
        warnings.warn(
            f"Occurrence columns this loader does not know: {unknown}. Left as they came.",
            stacklevel=3,
        )
    sort = [c for c in ("subject_id", "period_start", "habit_id") if c in out]
    return out.sort_values(sort).reset_index(drop=True) if sort else out


def _coerce_instrument_changes(frame: pd.DataFrame) -> pd.DataFrame:
    """The ledger's contract: a date, and text everywhere else."""
    out = frame.copy()
    if "date" in out:
        out["date"] = pd.to_datetime(out["date"], format="%Y-%m-%d")
    for column in ("kind", "source", "slot", "measure", "before", "after", "ref"):
        if column in out:
            out[column] = out[column].astype("string")
    return out.sort_values("date").reset_index(drop=True) if "date" in out else out


def load_csv(path: str | Path) -> Export:
    """Load a ``lifeos-research-*.csv`` export."""
    frame = pd.read_csv(path, keep_default_na=True)
    return Export(frame=_coerce(frame))


def load_json(path: str | Path) -> Export:
    """Load a ``lifeos-research-*.json`` export, including its caveats.

    Prefer this over :func:`load_csv`: the JSON envelope carries the schema
    version and the caveat list, so the file can say what it does not support.
    """
    payload = json.loads(Path(path).read_text())
    version = payload.get("schema_version")
    if version in OLDER_VERSIONS:
        warnings.warn(OLDER_VERSIONS[version], stacklevel=2)
    elif version != EXPECTED_SCHEMA_VERSION:
        warnings.warn(
            f"Export schema_version={version!r} but this loader expects "
            f"{EXPECTED_SCHEMA_VERSION}. Columns may have moved; check "
            "analysis/loader.py against the export before trusting results.",
            stacklevel=2,
        )
    occurrences = payload.get("occurrences")
    changes = payload.get("instrument_changes")
    return Export(
        frame=_coerce(pd.DataFrame(payload["rows"])),
        schema_version=version,
        generated_at=payload.get("generated_at"),
        caveats=tuple(payload.get("caveats", [])),
        occurrences=(
            _coerce_occurrences(pd.DataFrame(occurrences)) if occurrences is not None else None
        ),
        instrument_changes=(
            _coerce_instrument_changes(pd.DataFrame(changes)) if changes is not None else None
        ),
    )


def load(path: str | Path) -> Export:
    """Load either format, chosen by file extension."""
    path = Path(path)
    return load_json(path) if path.suffix.lower() == ".json" else load_csv(path)


def load_all(directory: str | Path = "exports") -> Export:
    """Load and concatenate every export in a directory.

    This is how two subjects are combined: each person exports their own file
    from their own device (RLS and the client-side build mean an export can only
    ever contain the exporter's own rows), and the files are stacked here.
    Rows stay tagged by ``subject_id``, so nothing is merged — only stacked.
    """
    directory = Path(directory)
    paths = sorted([*directory.glob("*.json"), *directory.glob("*.csv")])
    if not paths:
        raise FileNotFoundError(
            f"No exports found in {directory.resolve()}. "
            "Export from LifeOS: Settings -> Data -> Research dataset."
        )
    loaded = [load(p) for p in paths]
    frame = pd.concat([e.frame for e in loaded], ignore_index=True)

    if "subject_id" in frame and "date" in frame:
        before = len(frame)
        # Two exports from the same account (an older and a newer file) overlap
        # on date. Keep the last, which is the fresher export.
        frame = frame.drop_duplicates(subset=["subject_id", "date"], keep="last")
        if len(frame) < before:
            print(f"Dropped {before - len(frame)} duplicate subject/date rows across files.")
        frame = frame.sort_values(["subject_id", "date"]).reset_index(drop=True)

    caveats: tuple[str, ...] = ()
    for e in loaded:
        if e.caveats:
            caveats = e.caveats
            break

    # Occurrences stack the same way, and overlap the same way: an older and a
    # newer export from one account share periods, and the newer one wins.
    tables = [e.occurrences for e in loaded if e.occurrences is not None]
    occurrences = None
    if tables:
        occurrences = pd.concat(tables, ignore_index=True)
        key = [c for c in ("subject_id", "habit_id", "period_start") if c in occurrences]
        occurrences = occurrences.drop_duplicates(subset=key, keep="last")
        occurrences = occurrences.sort_values(key).reset_index(drop=True)

    # From whichever file carries one. Paths sort CSV before JSON, and a CSV has
    # no version, so taking the first file reported "None" for any folder that
    # held both formats of one export.
    versions = [e.schema_version for e in loaded if e.schema_version is not None]

    # The ledger describes the app, not the person, so every file carries the
    # same one up to the day it was exported. The newest file's is the longest.
    ledgers = [e for e in loaded if e.instrument_changes is not None]
    newest = max(ledgers, key=lambda e: e.generated_at or "", default=None)
    return Export(
        frame=frame,
        caveats=caveats,
        schema_version=max(versions) if versions else None,
        occurrences=occurrences,
        instrument_changes=newest.instrument_changes if newest else None,
    )


def by_subject(export: Export | pd.DataFrame) -> Iterator[tuple[str, pd.DataFrame]]:
    """Iterate ``(subject_id, frame)``, sorted by date within each subject.

    The safe default for anything that looks like a relationship. Pooling two
    people's rows mixes within-person and between-person variation, and at n=2
    the between-person part is not estimable anyway — so there is nothing to
    gain by pooling and a sign error to lose.
    """
    frame = export.frame if isinstance(export, Export) else export
    if "subject_id" not in frame:
        yield ("(unknown)", frame.sort_values("date"))
        return
    for subject, group in frame.groupby("subject_id", dropna=False):
        yield (str(subject), group.sort_values("date").reset_index(drop=True))
