import { addDays } from '../date';
import type { FindingEstimate } from './gate';

/**
 * How precise is that number, actually.
 *
 * Every claim this app has ever made is a point estimate. "Logged on 9 of 29
 * scheduled days (31%)" is true about the 29 days and silent about the only
 * question a reader has — whether 31% is what this habit *is*, or what a thin
 * month happened to look like. The honest answer for 9 of 29 is **17% to 49%**,
 * which is a different sentence and a more useful one.
 *
 * ── Why this is not the same job as the evidence gate ───────────────────────
 *
 * The gate (`./gate.ts`) decides *whether to speak*: a pre-declared minimum,
 * fixed in code, that stops the app stating a claim it has no business stating.
 * An interval decides *how loudly*. They are complements, not substitutes, and
 * adding intervals moves no threshold — a gate is a cliff by design, because
 * pre-registration has to be a rule rather than a judgement made per card.
 *
 * ── What is in here, and why each one ───────────────────────────────────────
 *
 * 1. **Wilson score interval** for proportions, not the textbook normal one.
 *    The normal interval is wrong exactly where this app lives: small n and
 *    proportions near 0 or 1. "Completed 0 of 8" has a normal interval of width
 *    zero — it claims certainty from the thinnest possible evidence.
 *
 * 2. **Order-statistic intervals** for medians, which assume no distribution at
 *    all. Task latency and start-time drift are skewed and bounded; a normal
 *    interval around their median would be a statement about a bell curve that
 *    is not there.
 *
 * 3. **Effective sample size** from lag-1 autocorrelation. This is the one that
 *    matters most here and the one `docs/ANALYTICS-PLAN.md` already argues for
 *    in prose: "every n in a daily self-report study is smaller than it looks."
 *    Consecutive days are not independent observations, so thirty days of mood
 *    carry rather less than thirty days of information, and an interval that
 *    divides by √30 is too narrow by a factor that nobody can eyeball.
 *
 * 4. **A separation test**, for the claims that pick a winner out of several
 *    candidates — the lowest weekday, the lowest two-hour window. Naming the
 *    smallest of seven noisy numbers is the multiple-comparisons problem the
 *    plan bars elsewhere, arriving through the front door.
 *
 * ── How to read one, and the assumption underneath ─────────────────────────
 *
 * Every interval is phrased as "consistent with ... anywhere from x to y",
 * which is what a confidence interval means and is not what people usually say
 * about one. It is a statement about the procedure: intervals built this way
 * cover the real value 95% of the time. It is *not* "a 95% chance the value is
 * in here", and the wording avoids inviting that reading.
 *
 * The effective-sample correction assumes the thing being measured is roughly
 * stable across the window, with day-to-day carry-over on top. A habit done
 * daily for ten days and then abandoned breaks that assumption — it is not a
 * noisy constant rate, it is two different rates — and the interval goes wide,
 * which is the right answer for the wrong reason. Wide is still the honest
 * reading: those thirty days say very little about what the rate *is*.
 *
 * Nothing here produces a p-value, and nothing here is a hypothesis test. An
 * interval says how much the data pins the number down; a test invites the
 * search for whichever comparison cleared a bar, which is the machine for
 * manufacturing findings that §2 exists to switch off.
 */

/** A two-sided interval. Units are whatever went in. */
export interface ConfidenceInterval {
  low: number;
  high: number;
}

/** An estimate and the range the data actually supports. */
export interface Estimated {
  /** The point estimate — the number the app would have shown on its own. */
  value: number;
  interval: ConfidenceInterval;
  /** Observations behind it. */
  n: number;
  /**
   * Independent-equivalent observations, once serial correlation is accounted
   * for. Equal to `n` for anything not measured day after day.
   */
  effectiveN: number;
}

/** 95%, two-sided, everywhere. One level, stated once, never tuned per card. */
export const Z_95 = 1.959964;

// ── Proportions ──────────────────────────────────────────────────────────────

/**
 * Wilson score interval for `k` successes in `n` trials.
 *
 * Chosen over the Wald (normal) interval for three reasons that all bite at
 * this app's sample sizes: it never leaves [0, 1], it has a sensible width at
 * k = 0 and k = n, and its actual coverage at n < 40 is close to the 95% it
 * claims where Wald's is nearer 80%.
 *
 * It is still an interval for *this* proportion under the assumption that the
 * trials are exchangeable. Scheduled days are not quite that — see
 * `effectiveNFor`, which the callers with a daily series apply first.
 */
export function wilson(k: number, n: number, z: number = Z_95): ConfidenceInterval {
  if (n <= 0) return { low: 0, high: 1 };
  const p = k / n;
  const z2 = z * z;
  const denominator = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denominator;
  const spread = (z / denominator) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { low: clamp01(centre - spread), high: clamp01(centre + spread) };
}

export function proportion(k: number, n: number, effectiveN?: number): Estimated {
  // The interval is computed on the *effective* count, so a correlated series
  // widens it; the point estimate stays the one actually observed.
  const nEff = effectiveN ?? n;
  const scaled = n > 0 ? Math.round((k / n) * nEff) : 0;
  return {
    value: n > 0 ? k / n : 0,
    interval: wilson(scaled, nEff),
    n,
    effectiveN: nEff,
  };
}

/**
 * A rate as something to draw: value, Wilson range on the effective n, 0–1 axis.
 * The point estimate is the observed rate; only the range uses `effectiveN`.
 */
export function rateEstimate(k: number, n: number, effectiveN?: number): FindingEstimate {
  const p = proportion(k, n, effectiveN);
  return {
    value: p.value,
    low: p.interval.low,
    high: p.interval.high,
    min: 0,
    max: 1,
    unit: 'percent',
  };
}

/**
 * Newcombe's interval for the difference between two independent proportions,
 * built from each side's Wilson interval.
 *
 * Used for "this window against the one before". The two windows are disjoint
 * sets of days, which is not the same as independent — a run of bad weeks
 * straddling the boundary correlates them — so this is a floor on the
 * uncertainty rather than the whole of it, and the caller says so.
 */
export function differenceInterval(
  k1: number,
  n1: number,
  k2: number,
  n2: number,
  z: number = Z_95,
): ConfidenceInterval {
  const a = wilson(k1, n1, z);
  const b = wilson(k2, n2, z);
  const p1 = n1 > 0 ? k1 / n1 : 0;
  const p2 = n2 > 0 ? k2 / n2 : 0;
  return {
    low: p1 - p2 - Math.sqrt((p1 - a.low) ** 2 + (b.high - p2) ** 2),
    high: p1 - p2 + Math.sqrt((a.high - p1) ** 2 + (p2 - b.low) ** 2),
  };
}

// ── Means ────────────────────────────────────────────────────────────────────

/**
 * Mean and its t-interval, on `effectiveN` rather than `n`.
 *
 * Returns null below two effective observations: a mean of one has no spread to
 * describe, and an interval of zero width would claim certainty.
 */
export function mean(values: number[], effectiveN?: number): Estimated | null {
  const n = values.length;
  if (n === 0) return null;
  const nEff = Math.max(1, Math.min(effectiveN ?? n, n));
  const m = values.reduce((sum, v) => sum + v, 0) / n;
  if (nEff < 2)
    return { value: m, interval: { low: -Infinity, high: Infinity }, n, effectiveN: nEff };
  const variance = values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (n - 1 || 1);
  const se = Math.sqrt(variance / nEff);
  const t = tQuantile95(nEff - 1);
  return { value: m, interval: { low: m - t * se, high: m + t * se }, n, effectiveN: nEff };
}

/**
 * Two-sided 97.5% t quantile.
 *
 * Exact table to 30 degrees of freedom, where the difference from the normal
 * quantile is large enough to matter (2.57 against 1.96 at df = 5 is a third
 * wider), and a Cornish–Fisher expansion above it, which is within 0.002 of the
 * true value from df = 30 upward. Degrees of freedom are fractional once the
 * effective sample size is in play, so this interpolates rather than indexes.
 */
export function tQuantile95(df: number): number {
  if (df <= 0) return Infinity;
  const TABLE = [
    12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16,
    2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052,
    2.048, 2.045, 2.042,
  ];
  // The table covers df 1 to 30 inclusive; above it the expansion takes over.
  if (df > TABLE.length) return Z_95 + (Z_95 ** 3 + Z_95) / (4 * df);
  const lower = TABLE[Math.floor(df) - 1] ?? TABLE[0]!;
  const upper = TABLE[Math.ceil(df) - 1] ?? lower;
  const fraction = df - Math.floor(df);
  return lower + (upper - lower) * fraction;
}

// ── Medians ──────────────────────────────────────────────────────────────────

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

/**
 * Distribution-free interval for a median, from the order statistics.
 *
 * The interval is a pair of observed values: with the ranks chosen so that the
 * binomial tail below them is under 2.5% a side, [x₍ⱼ₎, x₍ₙ₊₁₋ⱼ₎] covers the
 * population median at least 95% of the time whatever the shape of the
 * distribution. That matters here because the quantities with medians — days
 * past due, minutes late, seconds spent answering — are skewed and bounded
 * below, and a normal interval around them would describe a bell curve that
 * does not exist.
 *
 * Null below six observations, where no pair of ranks reaches 95%: the honest
 * answer is that the data does not locate the median at all.
 */
export function medianInterval(values: number[]): ConfidenceInterval | null {
  const n = values.length;
  if (n < 6) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = lowerRankFor(n);
  if (rank < 1) return null;
  return { low: sorted[rank - 1]!, high: sorted[n - rank]! };
}

/**
 * The largest 1-based rank `j` whose binomial tail P(X < j) stays under 2.5%,
 * for X ~ Bin(n, ½).
 *
 * Computed exactly below n = 150 — the probabilities are built up iteratively
 * rather than through factorials, which overflow long before the sample sizes
 * do — and by normal approximation above it, where the two agree to a rank.
 */
function lowerRankFor(n: number): number {
  if (n > 150) {
    return Math.max(1, Math.floor(n / 2 - (Z_95 * Math.sqrt(n)) / 2));
  }
  let pmf = Math.pow(0.5, n);
  let cumulative = 0;
  for (let i = 0; i < n; i += 1) {
    // P(X ≤ i) has just passed the tail budget, so the last rank that fits is i.
    if (cumulative + pmf > 0.025) return i;
    cumulative += pmf;
    pmf = (pmf * (n - i)) / (i + 1);
  }
  return 0;
}

export function medianEstimate(values: number[]): Estimated | null {
  if (values.length === 0) return null;
  const interval = medianInterval(values);
  return {
    value: median(values),
    interval: interval ?? { low: -Infinity, high: Infinity },
    n: values.length,
    effectiveN: values.length,
  };
}

// ── Serial correlation ───────────────────────────────────────────────────────

/**
 * Lag-1 autocorrelation of a daily series, counting only pairs that are
 * genuinely consecutive days.
 *
 * A gap breaks adjacency: Monday and Thursday are not a lag-1 pair, and
 * treating every pair of *recorded* values as adjacent would read a sparse
 * month as a smooth one. Entries arrive keyed by date and the pairing is done
 * on the calendar, not on position in the array.
 */
export function lag1Autocorrelation(series: { date: string; value: number }[]): number {
  if (series.length < 4) return 0;
  const byDate = new Map(series.map((p) => [p.date, p.value]));
  const values = series.map((p) => p.value);
  const m = values.reduce((sum, v) => sum + v, 0) / values.length;
  const sumSquares = values.reduce((sum, v) => sum + (v - m) ** 2, 0);
  if (sumSquares === 0) return 0;

  let covariance = 0;
  let pairs = 0;
  for (const point of series) {
    const next = byDate.get(addDays(point.date, 1));
    if (next === undefined) continue;
    covariance += (point.value - m) * (next - m);
    pairs += 1;
  }
  // Too few adjacent pairs to estimate a correlation from. Zero is the
  // conservative answer only in the sense that it changes nothing; the caller
  // keeps its raw n, which is what it would have used anyway.
  if (pairs < 3) return 0;
  // Mean cross-product over the pairs that exist, divided by the mean squared
  // deviation over every point. Dividing the sum of cross-products by the sum
  // of squares — the textbook form — assumes every point has a successor, and
  // would read a month with four adjacent pairs as almost uncorrelated.
  return covariance / pairs / (sumSquares / series.length);
}

/**
 * Independent-equivalent observations for a series with lag-1 correlation `rho`.
 *
 * The standard AR(1) correction, n·(1−ρ)/(1+ρ): at ρ = 0.5 a month of daily
 * answers carries the information of ten independent ones, which is the whole
 * reason this module exists.
 *
 * Negative correlation is floored at zero rather than used. It would *increase*
 * the effective sample above n, and a day-to-day see-saw in a self-report
 * measure is far more likely to be noise in a short series than a real
 * alternation worth taking credit for.
 */
export function effectiveNFor(n: number, rho: number): number {
  const r = Math.min(Math.max(rho, 0), 0.95);
  return Math.max(1, (n * (1 - r)) / (1 + r));
}

/** Convenience: effective n for a dated daily series. */
export function effectiveNOfSeries(series: { date: string; value: number }[]): number {
  return effectiveNFor(series.length, lag1Autocorrelation(series));
}

/**
 * Effective n for a series whose neighbours are consecutive *positions* — a
 * habit's periods, a routine's scheduled days or its runs — whatever the
 * calendar distance between them.
 *
 * Pairing on calendar days is right for a daily self-report, where a missing
 * day is a hole and must not make its neighbours adjacent. It is wrong for a
 * schedule: a weekly habit's periods are a week apart and a Monday–Wednesday–
 * Friday routine's two or three days apart, so calendar pairing found no
 * neighbours for either and the carry-over correction silently never applied.
 * `n` defaults to the series length; pass it when the evidence is counted in
 * other units (a multi-count habit's planned times).
 */
export function effectiveNOfSequence(values: number[], n = values.length): number {
  const series = values.map((value, i) => ({ date: addDays(SEQUENCE_ORIGIN, i), value }));
  return effectiveNFor(n, lag1Autocorrelation(series));
}

/** Any fixed day: only the spacing of the synthetic dates matters. */
const SEQUENCE_ORIGIN = '2000-01-01';

// ── The longest run ──────────────────────────────────────────────────────────

/**
 * The longest run of successes a fair process at rate `p` would throw up in `n`
 * tries, on average.
 *
 * The reason this function exists at all: **a maximum is the worst-behaved
 * number on the page.** The longest streak in a series grows with the length of
 * the series even when nothing whatever changes about the behaviour — watch a
 * habit for ninety days instead of thirty and its best run gets longer, because
 * there were more chances for one, not because the habit got stronger. Printing
 * "longest run: 9 days" next to a different habit's "longest run: 5" compares
 * two observation windows as much as two habits.
 *
 * So the app never prints a longest run on its own. It prints it against this —
 * what the habit's *own rate* would have produced by chance in a window this
 * size — which turns a number that always sounds impressive into one that
 * sometimes is.
 *
 * Erdős–Rényi: log base 1/p of n(1−p), plus the Euler–Mascheroni correction,
 * which brings it within about a tenth of a day across the range this app sees.
 * Thirty coin flips give a longest head-run of about four; a habit at 90% over
 * thirty days gives about twenty-five.
 */
export function expectedLongestRun(n: number, p: number): number {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  const base = Math.log(1 / p);
  const EULER = 0.5772156649;
  return Math.max(0, Math.log(n * (1 - p)) / base + EULER / base - 0.5);
}

// ── Picking a winner out of several ──────────────────────────────────────────

/**
 * Whether the best candidate is actually separated from the next best.
 *
 * "Your energy is lowest on Tuesdays" is a claim about seven numbers, picked by
 * looking at all seven — the multiple-comparisons shape §2 bars between
 * variables, arriving inside a single one. The rule here is that a winner is
 * named only when its interval does not overlap the runner-up's.
 *
 * Non-overlap is deliberately stricter than a test of the difference at the
 * same level (two 95% intervals can overlap while the difference still clears
 * 95%). The conservative direction is the right one for a claim the app picked
 * out of a field by being the smallest.
 */
export function separated(best: ConfidenceInterval, runnerUp: ConfidenceInterval): boolean {
  return best.high < runnerUp.low || runnerUp.high < best.low;
}

// ── Saying it out loud ───────────────────────────────────────────────────────

/** "17% to 49%" */
export function percentRange(interval: ConfidenceInterval): string {
  return `${Math.round(clamp01(interval.low) * 100)}% to ${Math.round(clamp01(interval.high) * 100)}%`;
}

/** "between 4.8 and 6.1" at the given precision. */
export function range(interval: ConfidenceInterval, digits = 1): string {
  if (!Number.isFinite(interval.low) || !Number.isFinite(interval.high)) return 'unbounded';
  return `${interval.low.toFixed(digits)} to ${interval.high.toFixed(digits)}`;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}
