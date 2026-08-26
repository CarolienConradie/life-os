/**
 * Descriptive statistics for the baseline phase.
 *
 * Everything here is deliberately plain: counts, spread, and rolling means. No
 * correlations, no regressions, no trend tests, no significance — the baseline
 * question is "what does my normal actually look like", and inferential
 * statistics on 14 days of autocorrelated self-report would produce confident
 * numbers that mean very little.
 *
 * Every function ignores nulls rather than treating them as zero, and every one
 * reports how many values it actually had, so a statistic computed from three
 * observations can never be mistaken for one computed from thirty.
 */

/** Drop nulls. The single place missing data is handled, so it is handled once. */
function present(values: (number | null)[]): number[] {
  return values.filter((v): v is number => v != null);
}

export interface Descriptives {
  /** How many days actually had a value — read this before reading the rest. */
  n: number;
  /** How many days were in the window, answered or not. */
  ofDays: number;
  mean: number | null;
  /** Sample standard deviation (n−1). Null below two observations. */
  sd: number | null;
  min: number | null;
  max: number | null;
  median: number | null;
  /** Interquartile range — spread that a single unusual day cannot inflate. */
  iqr: number | null;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 1) return sorted[0]!;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export function describe(values: (number | null)[]): Descriptives {
  const xs = present(values);
  const ofDays = values.length;
  if (xs.length === 0) {
    return { n: 0, ofDays, mean: null, sd: null, min: null, max: null, median: null, iqr: null };
  }
  const sorted = [...xs].sort((a, b) => a - b);
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  // Sample SD, not population: these are a sample of days, not every day that
  // will ever exist. Undefined at n=1 rather than reported as 0 — one
  // observation has unknown spread, not no spread.
  const sd =
    xs.length < 2
      ? null
      : Math.sqrt(xs.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (xs.length - 1));

  return {
    n: xs.length,
    ofDays,
    mean,
    sd,
    min: sorted[0]!,
    max: sorted[sorted.length - 1]!,
    median: quantile(sorted, 0.5),
    iqr: xs.length < 4 ? null : quantile(sorted, 0.75) - quantile(sorted, 0.25),
  };
}

/**
 * Trailing rolling mean over `window` days.
 *
 * A position is `null` until the window is genuinely full. The alternative —
 * averaging whatever happens to be there — makes the first points of the line
 * noisier than the rest while looking exactly as confident, which is the kind
 * of chart that invents a trend.
 *
 * Nulls inside a full window are skipped rather than treated as zero, but a
 * window needs at least `minPresent` real values to report anything.
 */
export function rollingMean(
  values: (number | null)[],
  window: number,
  minPresent = Math.ceil(window / 2),
): (number | null)[] {
  return values.map((_, i) => {
    if (i + 1 < window) return null;
    const slice = present(values.slice(i + 1 - window, i + 1));
    if (slice.length < minPresent) return null;
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
}

export interface Coverage {
  /** Days with a value. */
  answered: number;
  /** Days in the window. */
  total: number;
  /** answered / total, or null for an empty window. */
  rate: number | null;
}

export function coverage(values: (number | null)[]): Coverage {
  const answered = present(values).length;
  return {
    answered,
    total: values.length,
    rate: values.length ? answered / values.length : null,
  };
}

/** Share of days where a boolean was true. Nulls are not possible here. */
export function shareTrue(values: boolean[]): number | null {
  if (values.length === 0) return null;
  return values.filter(Boolean).length / values.length;
}

/**
 * The longest run of consecutive days with no value.
 *
 * Reported alongside coverage because the two say different things: 50%
 * coverage scattered across a fortnight is a usable series, while the same 50%
 * as one solid week of silence is two short series with a hole between them.
 */
export function longestGap(values: (number | null)[]): number {
  let best = 0;
  let run = 0;
  for (const v of values) {
    if (v == null) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
  }
  return best;
}
