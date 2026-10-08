import type { AppDay, DailyStateCheckIn, Habit, ISODateString, MoodCheckIn, Task } from '@/types';

import { addDays, localDayOf, todayISO } from '../date';
import { buildDayShape, slotCoverage, slotDeltas } from '../research/dayShape';
import { buildCoverage, coverageFinding } from './coverage';
import {
  effectiveNFor,
  lag1Autocorrelation,
  medianInterval,
  percentRange,
  range,
  rateEstimate,
  separated,
  tQuantile95,
} from './estimate';
import { EVIDENCE_GATES, type Finding, finding } from './gate';
import { buildHabitFindings } from './habits';

/**
 * The findings list — fixed in code, computed the same way every time.
 *
 * This is the pre-registration rule from `docs/ANALYTICS-PLAN.md` §2 made
 * literal: the app computes *this* set and gates each one, rather than
 * searching for whichever comparison currently looks strongest. Adding a
 * finding is an edit to this file and a decision on the record; it is not
 * something the data can do on its own.
 *
 * Every finding here is about **one variable**. Nothing relates two, at any
 * sample size — see the gate module for why.
 *
 * A finding below its threshold is still returned. The wait is the point: "needs
 * 9 more days" says something about the dataset, while omitting the card would
 * make an absent finding indistinguishable from one with nothing to say.
 */

export interface FindingsInput {
  state: DailyStateCheckIn[];
  moods: MoodCheckIn[];
  habits: Habit[];
  tasks: Task[];
  /** date → what the app knows about the day itself, for the coverage finding.
   *  Absent is fine: it only fills forward from migration 0049, and coverage
   *  states less rather than guessing. */
  appDays?: Record<ISODateString, AppDay>;
}

/**
 * The measure the time-of-day findings are about.
 *
 * The screen lets you pick one and keeps it across its views, so the findings
 * have to follow it. They used to be hardcoded to energy and mood respectively,
 * which meant a page you had switched to "Stress" still opened with a sentence
 * about your energy — the subject silently changing under the reader.
 */
export type FindingMeasure = 'mood' | 'energy' | 'stress';

const MEASURE_WORD: Record<FindingMeasure, string> = {
  mood: 'Mood',
  energy: 'Energy',
  stress: 'Stress',
};

export function buildFindings(
  input: FindingsInput,
  days: number,
  today: ISODateString = todayISO(),
  measure: FindingMeasure = 'energy',
): Finding[] {
  return [
    // Coverage leads, because it is the finding that says whether the rest can
    // be read at all. Everything below it describes a stretch of calendar; this
    // one describes how much of that stretch the instrument saw.
    coverageFinding(buildCoverage(input, days, today), days),
    lowPoint(input, measure, days, today),
    slotDrift(input, measure, days, today),
    ...buildHabitFindings(input.habits, days, today),
    taskLatency(input, days, today),
  ];
}

// ── Time of day ──────────────────────────────────────────────────────────────

/**
 * The interval around one two-hour window's mean.
 *
 * Readings inside a bucket come from different days at the same hour, so they
 * carry far less day-to-day correlation than a daily series does and no
 * effective-sample correction is applied — the thing that would correlate them
 * is the week, not the night before.
 */
function bucketInterval(bucket: { mean: number; n: number; sd: number | null }) {
  if (bucket.sd === null || bucket.n < 2) return null;
  const t = tQuantile95(bucket.n - 1);
  const half = (t * bucket.sd) / Math.sqrt(bucket.n);
  return { low: bucket.mean - half, high: bucket.mean + half };
}

/** "14:00" from a fractional hour. */
function clock(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * The two-hour window a bucket covers, in words.
 *
 * `buildDayShape` labels a bucket by its **midpoint** (a 14:00–16:00 bucket is
 * reported as 15), so the edges are the midpoint ± an hour. Printing the label
 * itself would name a window an hour later than the readings in it.
 */
function window2h(midpointHour: number): string {
  return `${clock(midpointHour - 1)} and ${clock(midpointHour + 1)}`;
}

/**
 * When energy tends to sit lowest.
 *
 * Two thresholds apply, per the plan: enough observations overall to talk about
 * a typical day at all, *and* enough inside the winning two-hour window to
 * believe that window in particular. Whichever is binding is the one reported,
 * so the wait names the thing actually missing rather than a total that is
 * already large enough.
 */
function lowPoint(
  input: FindingsInput,
  measure: FindingMeasure,
  days: number,
  today: ISODateString,
): Finding {
  const shape = buildDayShape({ state: input.state, moods: input.moods }, measure, days, today);
  const track = shape.tracks[0];
  const total = track?.points.length ?? 0;
  const buckets = (track?.buckets ?? []).filter((b) => b.n >= EVIDENCE_GATES.timeOfDayBucket);

  const low = buckets.reduce<(typeof buckets)[number] | null>(
    (best, b) => (best === null || b.mean < best.mean ? b : best),
    null,
  );
  const high = buckets.reduce<(typeof buckets)[number] | null>(
    (best, b) => (best === null || b.mean > best.mean ? b : best),
    null,
  );

  // Second-lowest, which is what "lowest" has to beat. Comparing the winner
  // with the *highest* window instead would be comparing the two extremes of a
  // field the app picked both ends of.
  const ranked = [...buckets].sort((a, b) => a.mean - b.mean);
  const runnerUp = ranked[1] ?? null;

  const spec = {
    id: 'low-point',
    title: `Where ${measure} sits lowest in the day`,
    statement: () => `${MEASURE_WORD[measure]} usually sits lowest between ${window2h(low!.hour)}.`,
    figure: () => window2h(low!.hour).replace(' and ', '–'),
    estimate: () => {
      const band = bucketInterval(low!) ?? { low: low!.mean, high: low!.mean };
      return {
        value: low!.mean,
        low: band.low,
        high: band.high,
        min: track?.scaleMin ?? 1,
        max: track?.scaleMax ?? 10,
        unit: 'score' as const,
      };
    },
    /**
     * The lowest of eight windows is the smallest of eight noisy numbers, and
     * the smallest of eight noisy numbers is low partly because it is noisy.
     * The window is named only when its interval clears the next one's —
     * non-overlap, which is stricter than a test of the difference and is the
     * conservative direction for a claim picked out of a field.
     */
    blockedBy: () => {
      if (!runnerUp || !low) return null;
      const a = bucketInterval(low);
      const b = bucketInterval(runnerUp);
      if (!a || !b || separated(a, b)) return null;
      return `Two windows are tied for lowest within the noise — ${window2h(low.hour)} and ${window2h(runnerUp.hour)} overlap, so neither is named.`;
    },
    precision: () => {
      const band = bucketInterval(low!);
      return band
        ? `Consistent with an average anywhere from ${range(band)} in that window, against ${high!.mean.toFixed(1)} at the day's high point.`
        : `Mean ${low!.mean.toFixed(1)} there, from ${low!.n} readings.`;
    },
    detail: () =>
      `Mean ${low!.mean.toFixed(1)} there (n=${low!.n}), against ${high!.mean.toFixed(1)} between ${window2h(
        high!.hour,
      )} (n=${high!.n}).`,
    unit: 'readings',
  };

  // Not enough of the day recorded to describe its shape at all.
  if (total < EVIDENCE_GATES.timeOfDayClaim) {
    return finding({ ...spec, n: total, gate: 'timeOfDayClaim' });
  }
  // Plenty of readings overall, but scattered — no single window is dense
  // enough to name yet, so the shortfall reported is that window's, not the
  // total's. A reader with 40 readings spread thinly should be told which
  // number is actually holding the claim back.
  if (low === null || high === null) {
    const best = (track?.buckets ?? []).reduce((max, b) => Math.max(max, b.n), 0);
    return finding({
      ...spec,
      n: best,
      gate: 'timeOfDayBucket',
      unit: 'readings in a single two-hour window',
    });
  }
  // One window dense enough is not a lowest window: "lowest" needs another
  // window to be lower than, and the detail would compare the window with
  // itself. The wait reported is the second window's.
  if (low === high) {
    const counts = (track?.buckets ?? []).map((b) => b.n).sort((a, b) => b - a);
    return finding({
      ...spec,
      n: counts[1] ?? 0,
      gate: 'timeOfDayBucket',
      unit: 'readings in a second two-hour window',
    });
  }
  return finding({ ...spec, n: total, gate: 'timeOfDayClaim' });
}

/**
 * Morning → evening movement in the chosen measure.
 *
 * Counted in *days with both ends recorded*, which is the only honest
 * denominator: a day missing its evening has no delta, and treating it as "no
 * change" would invent one.
 */
function slotDrift(
  input: FindingsInput,
  measure: FindingMeasure,
  days: number,
  today: ISODateString,
): Finding {
  const deltas = slotDeltas(input.state, measure, days, today);
  const higher = deltas.filter((d) => d.delta > 0).length;
  const lower = deltas.filter((d) => d.delta < 0).length;
  const level = deltas.length - higher - lower;

  /** The dominant direction's rate, on the effective number of days. */
  const driftEstimate = () => {
    const count = higher >= lower ? higher : lower;
    const series = deltas.map((d) => ({
      date: d.date,
      value: (higher >= lower ? d.delta > 0 : d.delta < 0) ? 1 : 0,
    }));
    return rateEstimate(
      count,
      deltas.length,
      effectiveNFor(deltas.length, lag1Autocorrelation(series)),
    );
  };

  return finding({
    id: 'slot-drift',
    title: `How ${measure} moves from morning to evening`,
    n: deltas.length,
    gate: 'pairedSlots',
    unit: 'days with both ends recorded',
    // A day with one end recorded contributes nothing, and that is usually
    // what the wait is made of rather than days with nothing at all.
    gap: () => {
      const counts = slotCoverage(input.state, measure, days, today);
      if (counts.morningOnly === 0 && counts.eveningOnly === 0) {
        return 'A day counts only when both the morning and the evening were recorded.';
      }
      const parts: string[] = [];
      if (counts.morningOnly > 0) parts.push(`${counts.morningOnly} had a morning but no evening`);
      if (counts.eveningOnly > 0) parts.push(`${counts.eveningOnly} had an evening but no morning`);
      return `${parts.join(', ')} — a day contributes nothing unless both ends are there.`;
    },
    // Stated in whichever direction actually dominates. Always phrasing it as
    // "higher in the evening" made a measure that reliably *falls* — stress,
    // most evenings — read as "higher on 0 of 26 days", which is true, useless,
    // and briefly baffling.
    statement: () => {
      const [word, count] = higher >= lower ? ['higher', higher] : ['lower', lower];
      return `${MEASURE_WORD[measure]} was ${word} in the evening on ${count} of ${deltas.length} days with both ends recorded.`;
    },
    precision: () => {
      const e = driftEstimate();
      return `Consistent with that happening on anywhere from ${percentRange(e)} of days.`;
    },
    figure: () => `${higher >= lower ? higher : lower} of ${deltas.length}`,
    estimate: () => driftEstimate(),
    detail: () => {
      const counter = higher >= lower ? `Lower on ${lower}` : `Higher on ${higher}`;
      return `${counter}, unchanged on ${level}. Median change ${signed(median(deltas.map((d) => d.delta)))}.`;
    },
  });
}

// ── Behaviour ────────────────────────────────────────────────────────────────

// Habit adherence lives in `./habits.ts`. It moved out when a period stopped
// being "a day in the window" — a habit's own cadence, its creation date and
// the day still in progress all decide the denominator, and that is a roll-up
// rather than a loop.

/**
 * How long a completed task waits past its due date.
 *
 * Median rather than mean: one task finished three weeks late would drag an
 * average into describing nothing that ever happens. Only tasks with both a due
 * date and a completion time count — an undated task cannot be late.
 */
function taskLatency(input: FindingsInput, days: number, today: ISODateString): Finding {
  const from = addDays(today, -(days - 1));
  const lags: number[] = [];
  for (const task of input.tasks) {
    if (!task.dueDate || !task.completedAt) continue;
    const done = localDayOf(task.completedAt);
    if (done < from || done > today) continue;
    lags.push(daysBetween(task.dueDate, done));
  }
  const onTime = lags.filter((l) => l <= 0).length;

  return finding({
    id: 'task-latency',
    title: 'How long a task waits past its due date',
    n: lags.length,
    gate: 'taskLatency',
    unit: 'completed dated tasks',
    // Why this one waits is almost never "not enough tasks" — it is tasks
    // finished without a due date, which cannot be late and so cannot count.
    // Saying only "needs 4 more" invites the reasonable but wrong conclusion
    // that the app is not seeing the work.
    gap: () => {
      const undated = input.tasks.filter((t) => !t.dueDate && t.completedAt).length;
      return undated > 0
        ? `${undated} completed ${undated === 1 ? 'task' : 'tasks'} in this window had no due date, so ${undated === 1 ? 'it is' : 'they are'} not counted here — a task with no due date cannot be late.`
        : 'Only tasks with both a due date and a completion count.';
    },
    statement: () => {
      const m = median(lags);
      return m <= 0
        ? 'Tasks were typically completed on or before the day they were due.'
        : `Tasks were typically completed ${formatDays(m)} after their due date.`;
    },
    // An order-statistic interval: days-past-due is bounded below and has a
    // long right tail, so a normal interval around its median would describe a
    // bell curve that is not there.
    precision: () => {
      const band = medianInterval(lags);
      return band
        ? `Consistent with a typical wait anywhere from ${lagWord(band.low)} to ${lagWord(band.high)}.`
        : 'Too few completed dated tasks to say how far that typical wait could move.';
    },
    figure: () => {
      const m = median(lags);
      return m <= 0 ? 'On time' : `${formatDays(m)} late`;
    },
    estimate: () => {
      const m = median(lags);
      const band = medianInterval(lags) ?? { low: m, high: m };
      // An axis from a week early to two weeks late, widened if the data needs it.
      return {
        value: m,
        low: band.low,
        high: band.high,
        min: Math.min(-7, band.low),
        max: Math.max(14, band.high),
        unit: 'days' as const,
      };
    },
    detail: () =>
      `${onTime} of ${lags.length} were finished on or before the due date; the slowest waited ${formatDays(
        Math.max(...lags),
      )}.`,
  });
}

// ── Small shared arithmetic ──────────────────────────────────────────────────

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

/** A signed lag in words: "2 days early", "on the due date", "3 days late". */
function lagWord(days: number): string {
  const d = Math.round(days);
  if (d === 0) return 'the due date';
  return d > 0 ? `${formatDays(d)} late` : `${formatDays(-d)} early`;
}

function formatDays(n: number): string {
  return n === 1 ? '1 day' : `${n} days`;
}

/** Whole days from `a` to `b`, both ISO dates. */
function daysBetween(a: ISODateString, b: ISODateString): number {
  const ms = new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime();
  return Math.round(ms / 86400000);
}
