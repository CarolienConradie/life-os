import type {
  AppDay,
  Habit,
  HabitSkip,
  HabitSkipReason,
  ISODateString,
  ISODateTimeString,
} from '@/types';

import { buildHabitPeriods } from '../analytics/habits';
import { addDays, todayISO } from '../date';

/**
 * The missingness dataset: one row per scheduled habit occurrence.
 *
 * The day-grain dataset (`dataset.ts`) carries counts — habits scheduled,
 * completed, skipped excused, skipped owned — which is the right shape for
 * relating a day to a day and the wrong one for the question the study brief
 * actually asks: *which* occurrences go missing, and is a missed one a decision,
 * an absence or silence? Counts summed over a day cannot answer that. This
 * can, because each row is one thing that came round and what became of it.
 *
 * ── Built on the same refusals as the app ───────────────────────────────────
 *
 * Periods come from `buildHabitPeriods`, so a row exists only for an occurrence
 * the app itself would count: never a day before the habit existed, never a
 * period still in progress, and a weekly habit in whole Mon–Sun weeks. The
 * notebook and the screen therefore cannot disagree about the denominator.
 *
 * ── Three columns that are null before their measurement began ──────────────
 *
 * `app_opened` (migration 0049) and `logged_same_day` (migration 0043) only
 * exist from the day their logs started filling. Before that each is null —
 * unknown — never false. A completion ticked on a later day is deliberately
 * stored with no time (`completionLog.ts`), so once timing began an untimed
 * completion *is* a back-dated one; before it began, an untimed completion is
 * simply untimed. The log's start is taken across every habit on the account,
 * since timing began for all of them at once.
 *
 * No free text leaves the app here, matching the day-grain export: a habit is
 * an id and a category, never its name.
 */

export type OccurrenceOutcome =
  /** Done — the target for the period met. */
  | 'logged'
  /** Some of a multi-count target, nothing recorded about the rest. */
  | 'partial'
  /** Skipped, with the streak kept. */
  | 'excused'
  /** Skipped, owned as a miss. */
  | 'owned'
  /** Due, and nothing recorded either way. */
  | 'silent';

export interface HabitOccurrence {
  subject_id: string | null;
  habit_id: string;
  habit_category: string;
  cadence: string;
  /** 'day', or 'week' for a weekly habit counted Mon–Sun. */
  period: 'day' | 'week';
  /** The day, or the Monday of the week. */
  period_start: ISODateString;
  /** 0 = Sunday. Null for a week. */
  day_of_week: number | null;
  planned: number;
  credited: number;
  outcome: OccurrenceOutcome;
  skip_reason: HabitSkipReason | null;
  /** Day periods only. Null before the open log began, and for weeks. */
  app_opened: boolean | null;
  /** Day periods only. Null for weeks. */
  day_closed: boolean | null;
  /** When the first completion of the day was tapped. Null when untimed. */
  first_logged_at: ISODateTimeString | null;
  /**
   * True when logged on the day it is for; false when ticked on a later day;
   * null when there was no completion, or before completion timing began.
   */
  logged_same_day: boolean | null;
}

export const OCCURRENCE_COLUMNS: (keyof HabitOccurrence)[] = [
  'subject_id',
  'habit_id',
  'habit_category',
  'cadence',
  'period',
  'period_start',
  'day_of_week',
  'planned',
  'credited',
  'outcome',
  'skip_reason',
  'app_opened',
  'day_closed',
  'first_logged_at',
  'logged_same_day',
];

export interface OccurrenceInput {
  habits: Habit[];
  appDays?: Record<string, AppDay>;
  subjectId?: string | null;
}

/** The skip recorded against a period, the latest one when a week holds several. */
function skipFor(habit: Habit, from: ISODateString, to: ISODateString): HabitSkip | undefined {
  return (habit.skips ?? [])
    .filter((s) => s.date >= from && s.date <= to)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
}

export function buildOccurrenceDataset(
  input: OccurrenceInput,
  days: number,
  today: ISODateString = todayISO(),
): HabitOccurrence[] {
  const appDays = input.appDays ?? {};
  const openLogBegins = Object.keys(appDays).sort()[0] ?? null;
  const timingBegins =
    input.habits.flatMap((h) => (h.completionLog ?? []).map((e) => e.date)).sort()[0] ?? null;

  const rows: HabitOccurrence[] = [];
  for (const habit of input.habits) {
    // A quit habit has no occurrences: nothing was ever owed.
    if (habit.archived || habit.kind === 'quit') continue;
    const weekly = habit.cadence === 'weekly';
    for (const p of buildHabitPeriods(habit, days, today)) {
      const end = weekly ? addDays(p.start, 6) : p.start;
      const skip = skipFor(habit, p.start, end);
      const outcome: OccurrenceOutcome =
        p.credited >= p.planned
          ? 'logged'
          : p.miss === 'excused'
            ? 'excused'
            : p.miss === 'owned'
              ? 'owned'
              : p.credited > 0
                ? 'partial'
                : 'silent';

      const timed = (habit.completionLog ?? [])
        .filter((e) => e.date >= p.start && e.date <= end)
        .map((e) => e.at)
        .sort();
      const firstLoggedAt = timed[0] ?? null;
      const timingKnown = timingBegins !== null && p.start >= timingBegins;
      const loggedSameDay =
        p.credited === 0 ? null : firstLoggedAt ? true : timingKnown ? false : null;

      const appDay = weekly ? undefined : appDays[p.start];
      rows.push({
        subject_id: input.subjectId ?? null,
        habit_id: habit.id,
        habit_category: habit.category,
        cadence: habit.cadence,
        period: weekly ? 'week' : 'day',
        period_start: p.start,
        day_of_week: weekly ? null : new Date(`${p.start}T00:00:00`).getDay(),
        planned: p.planned,
        credited: p.credited,
        outcome,
        // Only on a skipped period. A week whose target was met after an
        // early skip was not skipped, whatever the skip record says.
        skip_reason: outcome === 'excused' || outcome === 'owned' ? (skip?.reason ?? null) : null,
        app_opened:
          weekly || openLogBegins === null || p.start < openLogBegins
            ? null
            : !!appDay?.firstOpenAt,
        day_closed: weekly ? null : !!appDay?.closedAt,
        first_logged_at: firstLoggedAt,
        // A weekly period's sessions are not one day's, so "the same day" does
        // not apply to it.
        logged_same_day: weekly ? null : loggedSameDay,
      });
    }
  }
  return rows.sort((a, b) =>
    a.period_start === b.period_start
      ? a.habit_id < b.habit_id
        ? -1
        : 1
      : a.period_start < b.period_start
        ? -1
        : 1,
  );
}
