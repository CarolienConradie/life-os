import { Platform, Share } from 'react-native';

import { INSTRUMENT_CHANGES, type InstrumentChange } from '@/constants/instrumentChanges';
import type { ISODateString } from '@/types';
import {
  buildResearchDataset,
  type DailyObservation,
  DATASET_COLUMNS,
  type ResearchDatasetInput,
  todayISO,
  toResearchCSV,
} from '@/utils';
import {
  buildOccurrenceDataset,
  type HabitOccurrence,
  OCCURRENCE_COLUMNS,
} from '@/utils/research/occurrences';

/**
 * Export the research dataset for analysis in Python.
 *
 * The app collects; Python analyses. Nothing here computes a statistic: it
 * serialises the same `buildResearchDataset` output the in-app dashboard reads,
 * so the file and the screen can never disagree.
 */

/** A year of daily rows is comfortably enough for any baseline analysis. */
export const DEFAULT_EXPORT_DAYS = 365;

export interface ResearchExportOptions {
  days?: number;
  today?: ISODateString;
}

/**
 * The JSON envelope. Carries the column list and a schema version alongside the
 * rows so a notebook can assert it is reading what it thinks it is, rather than
 * inferring the shape from whichever day happens to be first.
 */
export interface ResearchExportBundle {
  schema_version: number;
  generated_at: string;
  /** The account this export came from; also a per-row column. */
  subject_id: string | null;
  timezone: string | null;
  columns: string[];
  row_count: number;
  /** What the reader must not assume. Travels with the data on purpose. */
  caveats: string[];
  rows: DailyObservation[];
  /**
   * One row per scheduled habit occurrence (schema 4; `period_end` from 6): the missingness
   * dataset. JSON only: a CSV holds one table, and the day grain is that table.
   */
  occurrence_columns: string[];
  occurrence_count: number;
  occurrences: HabitOccurrence[];
  /**
   * Every dated change to what the check-ins ask (schema 5): one row per
   * affected question, with the old and new wording or scale. A series that
   * crosses a row's date joins two versions of a question.
   */
  instrument_changes: InstrumentChange[];
}

/**
 * 7: the `health_*` columns: what Apple Health recorded that day (migration
 *     0073), its unit in each name. All additive, all null without it.
 * 6: occurrences gain `period_end`, and `period` two values: 'month' for a
 *     habit counted per calendar month and 'stretch' for one counted per
 *     stretch of N days (`period_end` says how long it ran). The day-grain
 *     `rows` are unchanged; a span habit counts in them as a weekly one always
 *     has: due every day of its span, done once the span's target is met.
 * 5: `instrument_changes`: the dated ledger of every change to a question's
 *     wording or scale and to which questions a slot asks
 *     (`constants/instrumentChanges.ts`), one row per affected question. JSON
 *     only. Nothing in `rows` changed; the file can now say where a series
 *     joins two versions of a question.
 * 4: a second table, `occurrences`: one row per scheduled habit occurrence,
 *     with its outcome (logged, partial, excused, owned, silent), skip reason,
 *     whether the app was opened and the day closed, and whether a completion
 *     was ticked on the day it is for. JSON only. The day-grain `rows` are
 *     unchanged.
 * 3: five columns, all additive: `app_opened`, `first_open_at` and
 *     `day_closed` (migration 0049, the app's own record of each day), and
 *     `morning_state_duration_ms` / `evening_state_duration_ms` (migration 0050,
 *     raw time spent answering). Shipped without this bump at first, and the
 *     Python loader read `first_open_at` as a number: every value NaN.
 *     `researchExport.fixture.test.ts` now fails when the export and the
 *     loader's fixtures disagree, which is what should have caught it.
 * 2: mood moved to a 1–10 scale on every surface (migration 0041). The
 *     `mood_*_1to5` columns are renamed to `mood_*` and joined by `mood_scale`,
 *     and `checkin_energy_mean` / `checkin_stress_mean` are added now that
 *     check-ins genuinely ask them.
 * 1: initial.
 */
export const RESEARCH_SCHEMA_VERSION = 7;

const CAVEATS = [
  'One row per local calendar day. Empty CSV fields and JSON nulls both mean "not recorded", never zero.',
  'Rate columns are null when nothing was scheduled that day; a null rate is not a 0% rate.',
  'State variables are separate constructs that share a 1-10 scale. Do not average them into an index.',
  'morning_state_coverage / evening_state_coverage give how many questions were answered. A slot answered 2/8 is not comparable to one answered 8/8.',
  'Evening "about today" items are same-day summaries of the day just lived, so regressing them on that same day\'s behaviour is close to tautological. Prefer lagged framing.',
  '*_entry_lag_days is non-zero for catch-up entries, answered up to 2 days after the day they describe.',
  'mood_scale says which scale the mood_* figures are on: 10 since the check-in moved to the ritual scale, 5 for older days. Never compare or pool the two without converting deliberately. A conversion is lossy, since a 1-5 answer can only land on five of the ten points.',
  'checkin_energy_mean / checkin_stress_mean are null before the check-in began asking them. Those older rows hold a hardcoded 5 that was never an answer, and are excluded rather than averaged into a fictitious midday reading.',
  'legacy_wellness_* comes from the retired wellness check-in. Inspection found roughly two thirds of those rows sitting at the QuickLog defaults (focus 6, stress 4, sleep_quality 6), i.e. never actually answered, over a handful of rows total. Do not analyse it; the columns exist for completeness only.',
  'Consecutive days are not independent observations. Expect autocorrelation.',
  "This study has TWO subjects. Analyse within-person first and compare afterwards. Pooling both people's daily rows into one regression mixes within-person and between-person variation and can reverse the sign of a relationship (Simpson's paradox). Group by subject_id.",
  'Each export contains one subject only: RLS scopes the data and the dataset is built client-side from the signed-in account. Pooling requires each person to export their own file.',
  'Missingness is not random: the days a ritual is skipped are disproportionately hard ones. ritual_skipped flags separate a decision from an absence.',
  'app_opened says whether the app was in the foreground at all that day. It is null (not false) for every day before the open log began (migration 0049): no row then means nothing was watching, not that the app went unopened. Treat the first non-null day as the start of that measurement.',
  'health_* columns are measured by a watch and a phone, not answered, and are null on any day nothing arrived: a watch on its charger is not a night without sleep. A night belongs to the day it ended on, and health_bedtime_min / health_wake_min count from the midnight that day began with, so 23:10 is -50. The last row is a day still in progress: its totals are not final. Sleep measured and sleep quality reported the same morning are two readings of one night, not a cause and its effect.',
  'day_closed marks a day the person later recorded as having had nothing more to log. It is a decision, usually made the next morning, and it can be true on a day the app was never opened. A blank day with day_closed is an answer; a blank day with app_opened false is an absence; a blank day with neither is silence.',
  'occurrences (JSON only) has one row per scheduled habit occurrence, built with the same rules the app counts by: no day before a habit existed, no period still in progress, weekly habits in whole Mon-Sun weeks. outcome is logged, partial (some of a multi-count target), excused, owned or silent (due, nothing recorded either way). Rows are not independent: occurrences of one habit on consecutive days, and of several habits on one day, are correlated.',
  "occurrences has no row for a day a habit was paused (migration 0053), as it has none for a day the habit was not scheduled: a pause takes the habit off its schedule. A gap in a habit's rows can therefore be a pause, the schedule, or the days before the habit existed, and never a missed occurrence. Those are rows with outcome silent.",
  'occurrences.skip_reason exists only on skips someone recorded, and only since migration 0050. Recorded skips are not a random sample of missed occurrences (silent ones carry no reason), so a reason distribution describes the explained skips, not the misses.',
  'occurrences.logged_same_day is null before completion timing began (migration 0043). After it, false means the completion was ticked on a later day: back-dated ticks are stored without a time on purpose. A back-dated occurrence has no time-of-day.',
  "instrument_changes (JSON only) lists every dated change to what the check-ins ask: a question reworded, a scale changed, a slot or a question added. A series crossing a row's date joins two versions of a question, and readings either side are not the same measurement. Split the series there, or say why pooling is defensible. date is the day the change shipped; readings on that day can be either version.",
  '*_state_duration_ms is raw time on the check-in screen, foregrounded. Null means unknown (before timing began, interrupted by leaving the app, or an edit that keeps the original duration), never fast or slow. Check-ins get quicker as the questions become familiar, so judge pace within-person and against a recent window, not against a fixed threshold. Durations over about fifteen minutes are a screen left open.',
];

export function buildResearchExport(
  input: ResearchDatasetInput,
  options: ResearchExportOptions = {},
): ResearchExportBundle {
  const days = options.days ?? DEFAULT_EXPORT_DAYS;
  const today = options.today ?? todayISO();
  const rows = buildResearchDataset(input, days, today);
  const occurrences = buildOccurrenceDataset(
    { habits: input.habits, appDays: input.appDays, subjectId: input.subjectId },
    days,
    today,
  );
  let timezone: string | null = null;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    timezone = null;
  }
  return {
    schema_version: RESEARCH_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    subject_id: input.subjectId ?? null,
    timezone,
    columns: DATASET_COLUMNS as string[],
    row_count: rows.length,
    caveats: CAVEATS,
    rows,
    occurrence_columns: OCCURRENCE_COLUMNS as string[],
    occurrence_count: occurrences.length,
    occurrences,
    instrument_changes: INSTRUMENT_CHANGES,
  };
}

/** Trigger a browser download (web) or the native share sheet. */
async function deliver(filename: string, body: string, mime: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    // The BOM keeps Excel from mangling UTF-8; pandas ignores it.
    const blob = new Blob([mime.startsWith('text/csv') ? `\uFEFF${body}` : body], {
      type: `${mime};charset=utf-8`,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  }
  try {
    await Share.share({ message: body, title: filename });
    return true;
  } catch {
    return false;
  }
}

export async function exportResearchCSV(
  input: ResearchDatasetInput,
  options: ResearchExportOptions = {},
): Promise<boolean> {
  const bundle = buildResearchExport(input, options);
  if (bundle.row_count === 0) return false;
  return deliver(`lifeos-research-${todayISO()}.csv`, toResearchCSV(bundle.rows), 'text/csv');
}

export async function exportResearchJSON(
  input: ResearchDatasetInput,
  options: ResearchExportOptions = {},
): Promise<boolean> {
  const bundle = buildResearchExport(input, options);
  if (bundle.row_count === 0) return false;
  return deliver(
    `lifeos-research-${todayISO()}.json`,
    JSON.stringify(bundle, null, 2),
    'application/json',
  );
}
