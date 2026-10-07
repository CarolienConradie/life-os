import {
  differenceInterval,
  effectiveNFor,
  effectiveNOfSeries,
  expectedLongestRun,
  lag1Autocorrelation,
  mean,
  median,
  medianEstimate,
  medianInterval,
  percentRange,
  proportion,
  separated,
  tQuantile95,
  wilson,
} from './estimate';

/**
 * Checked against published values rather than against itself.
 *
 * Statistics code is the easiest kind to get confidently wrong: every function
 * here returns a plausible number for every input, and a sign error or an n in
 * place of an n−1 produces an interval that looks exactly as reasonable as the
 * right one. So the expectations below are textbook figures — Wilson's own
 * worked examples, the standard order-statistic rank table, the t table — and
 * not whatever this implementation happened to print first.
 */

/** Rounded to the nearest tenth of a percentage point, for legibility. */
const pct = (x: number) => Math.round(x * 1000) / 10;

describe('Wilson score interval', () => {
  it('matches the published interval for 0 of 10', () => {
    // The case the normal interval gets catastrophically wrong: it returns
    // (0, 0), claiming certainty from eight days of nothing.
    const i = wilson(0, 10);
    expect(pct(i.low)).toBe(0);
    expect(pct(i.high)).toBe(27.8);
  });

  it('matches the published interval for 10 of 10', () => {
    const i = wilson(10, 10);
    expect(pct(i.low)).toBe(72.2);
    expect(pct(i.high)).toBe(100);
  });

  it('is symmetric about a half', () => {
    const i = wilson(5, 10);
    expect(pct(i.low)).toBe(23.7);
    expect(pct(i.high)).toBe(76.3);
  });

  it('gives 9 of 29 the interval the habit cards will now carry', () => {
    const i = wilson(9, 29);
    expect(pct(i.low)).toBe(17.3);
    expect(pct(i.high)).toBe(49.2);
  });

  it('narrows as the sample grows at a fixed rate', () => {
    const small = wilson(31, 100);
    const large = wilson(310, 1000);
    expect(small.high - small.low).toBeGreaterThan(large.high - large.low);
  });

  it('never leaves [0, 1]', () => {
    for (const [k, n] of [
      [0, 1],
      [1, 1],
      [0, 3],
      [3, 3],
    ] as const) {
      const i = wilson(k, n);
      expect(i.low).toBeGreaterThanOrEqual(0);
      expect(i.high).toBeLessThanOrEqual(1);
    }
  });

  it('is the whole range when there is nothing at all', () => {
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });
});

describe('proportion with a correlated series', () => {
  it('keeps the observed rate and widens the interval', () => {
    const naive = proportion(9, 29);
    const correlated = proportion(9, 29, 12);
    expect(correlated.value).toBeCloseTo(naive.value, 10);
    expect(correlated.interval.high - correlated.interval.low).toBeGreaterThan(
      naive.interval.high - naive.interval.low,
    );
    expect(correlated.n).toBe(29);
    expect(correlated.effectiveN).toBe(12);
  });
});

describe('difference between two windows', () => {
  it('spans zero when both windows say the same thing', () => {
    const d = differenceInterval(26, 30, 26, 30);
    expect(d.low).toBeLessThan(0);
    expect(d.high).toBeGreaterThan(0);
  });

  it('excludes zero only when the windows are far apart', () => {
    const d = differenceInterval(28, 30, 8, 30);
    expect(d.low).toBeGreaterThan(0);
  });
});

describe('t quantiles', () => {
  it('matches the table where the table matters', () => {
    expect(tQuantile95(1)).toBeCloseTo(12.706, 3);
    expect(tQuantile95(5)).toBeCloseTo(2.571, 3);
    expect(tQuantile95(10)).toBeCloseTo(2.228, 3);
    expect(tQuantile95(30)).toBeCloseTo(2.042, 3);
  });

  it('stays within 0.01 of the true value above the table', () => {
    // Published: df 40 → 2.021, df 60 → 2.000, df 120 → 1.980.
    expect(tQuantile95(40)).toBeCloseTo(2.021, 2);
    expect(tQuantile95(60)).toBeCloseTo(2.0, 2);
    expect(tQuantile95(120)).toBeCloseTo(1.98, 2);
  });

  it('interpolates for the fractional degrees of freedom an effective n gives', () => {
    const t = tQuantile95(10.5);
    expect(t).toBeLessThan(tQuantile95(10));
    expect(t).toBeGreaterThan(tQuantile95(11));
  });
});

describe('mean', () => {
  it('matches a hand-computed interval', () => {
    // 1..9: mean 5, s = 2.7386, se = 0.9129, t(8) = 2.306 → 5 ± 2.105.
    const m = mean([1, 2, 3, 4, 5, 6, 7, 8, 9])!;
    expect(m.value).toBe(5);
    expect(m.interval.low).toBeCloseTo(2.895, 2);
    expect(m.interval.high).toBeCloseTo(7.105, 2);
  });

  it('widens when the effective sample is smaller than the count', () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const naive = mean(values)!;
    const correlated = mean(values, 4)!;
    expect(correlated.value).toBe(naive.value);
    expect(correlated.interval.low).toBeLessThan(naive.interval.low);
    expect(correlated.interval.high).toBeGreaterThan(naive.interval.high);
  });

  it('refuses to pretend one observation locates a mean', () => {
    const m = mean([7])!;
    expect(m.value).toBe(7);
    expect(m.interval.low).toBe(-Infinity);
  });

  it('is null on nothing', () => {
    expect(mean([])).toBeNull();
  });
});

describe('median and its distribution-free interval', () => {
  it('is the middle, and the midpoint of the two middles', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it('uses the rank the standard table gives for n = 20', () => {
    // Table: ranks 6 and 15 for a 95% median interval at n = 20.
    const values = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(medianInterval(values)).toEqual({ low: 6, high: 15 });
  });

  it('uses the whole sample at n = 6, which is all 95% can buy', () => {
    const values = [1, 2, 3, 4, 5, 6];
    expect(medianInterval(values)).toEqual({ low: 1, high: 6 });
  });

  it('states no interval below six observations', () => {
    expect(medianInterval([1, 2, 3, 4, 5])).toBeNull();
  });

  it('is unmoved by an extreme value, unlike a mean', () => {
    const ordinary = Array.from({ length: 20 }, (_, i) => i + 1);
    const withOutlier = [...ordinary.slice(0, 19), 10_000];
    expect(median(withOutlier)).toBe(median(ordinary));
    expect(medianInterval(withOutlier)!.low).toBe(medianInterval(ordinary)!.low);
  });

  it('carries the n it was built from', () => {
    const e = medianEstimate([1, 2, 3, 4, 5, 6, 7])!;
    expect(e.value).toBe(4);
    expect(e.n).toBe(7);
  });
});

describe('lag-1 autocorrelation', () => {
  const day = (i: number) => `2026-09-${String(i + 1).padStart(2, '0')}`;

  it('is near zero for an alternating series', () => {
    // Perfectly anti-correlated: the estimator should be strongly negative, and
    // the effective-n correction floors it rather than taking credit for it.
    const series = Array.from({ length: 12 }, (_, i) => ({ date: day(i), value: i % 2 }));
    expect(lag1Autocorrelation(series)).toBeLessThan(-0.5);
    expect(effectiveNOfSeries(series)).toBe(12);
  });

  it('is high for a slow drift', () => {
    const series = Array.from({ length: 12 }, (_, i) => ({ date: day(i), value: i }));
    expect(lag1Autocorrelation(series)).toBeGreaterThan(0.6);
  });

  it('is zero for a flat series, which has no correlation to measure', () => {
    const series = Array.from({ length: 12 }, (_, i) => ({ date: day(i), value: 5 }));
    expect(lag1Autocorrelation(series)).toBe(0);
  });

  it('pairs on the calendar, not on position in the array', () => {
    // Every other day recorded: there are no adjacent pairs at all, so there is
    // no lag-1 correlation to estimate — and reading the array as consecutive
    // would invent one out of a fortnight's drift.
    const series = Array.from({ length: 8 }, (_, i) => ({ date: day(i * 2), value: i }));
    expect(lag1Autocorrelation(series)).toBe(0);
  });

  it('is unmoved by the order the series arrives in', () => {
    const series = Array.from({ length: 12 }, (_, i) => ({ date: day(i), value: (i * 7) % 5 }));
    const shuffled = [...series].reverse();
    expect(lag1Autocorrelation(shuffled)).toBeCloseTo(lag1Autocorrelation(series), 10);
  });

  it('says nothing from three points', () => {
    const series = [0, 1, 2].map((i) => ({ date: day(i), value: i }));
    expect(lag1Autocorrelation(series)).toBe(0);
  });
});

describe('effective sample size', () => {
  it('halves a month at the correlation a daily mood series usually has', () => {
    // rho = 0.33 → n·(1−0.33)/(1+0.33) ≈ n/2.
    expect(effectiveNFor(30, 1 / 3)).toBeCloseTo(15, 5);
  });

  it('leaves an uncorrelated series alone', () => {
    expect(effectiveNFor(30, 0)).toBe(30);
  });

  it('never exceeds n, whatever the correlation', () => {
    expect(effectiveNFor(30, -0.9)).toBe(30);
  });

  it('never falls below one', () => {
    expect(effectiveNFor(3, 0.99)).toBeGreaterThanOrEqual(1);
  });
});

describe('the longest run chance would give you', () => {
  it('lands within a fifth of a day of the simulated answer for coin flips', () => {
    // Published by simulation: the longest head-run averages 4.16 in 30 fair
    // flips and 5.99 in 100. The tolerance here *is* the claim — this is an
    // asymptotic approximation, and it is quoted to the nearest day on screen.
    expect(Math.abs(expectedLongestRun(30, 0.5) - 4.16)).toBeLessThan(0.2);
    expect(Math.abs(expectedLongestRun(100, 0.5) - 5.99)).toBeLessThan(0.2);
  });

  it('grows with the window at a fixed rate — which is the whole point', () => {
    // The same habit, watched for longer, has a longer best run. A card that
    // printed the maximum alone would read that as improvement.
    const short = expectedLongestRun(30, 0.8);
    const long = expectedLongestRun(90, 0.8);
    expect(long).toBeGreaterThan(short + 3);
  });

  it('is the whole window for something never missed', () => {
    expect(expectedLongestRun(30, 1)).toBe(30);
  });

  it('is nothing for something never done', () => {
    expect(expectedLongestRun(30, 0)).toBe(0);
    expect(expectedLongestRun(0, 0.5)).toBe(0);
  });
});

describe('naming a winner', () => {
  it('refuses when the two intervals overlap', () => {
    expect(separated({ low: 4, high: 6 }, { low: 5.5, high: 7 })).toBe(false);
  });

  it('allows it when they do not', () => {
    expect(separated({ low: 4, high: 5 }, { low: 5.5, high: 7 })).toBe(true);
  });

  it('is symmetric — the winner may be either side', () => {
    expect(separated({ low: 6, high: 7 }, { low: 4, high: 5 })).toBe(true);
  });
});

describe('wording', () => {
  it('reads a proportion interval as percentages', () => {
    expect(percentRange(wilson(9, 29))).toBe('17% to 49%');
  });
});
