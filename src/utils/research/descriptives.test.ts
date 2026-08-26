import {
  coverage,
  describe as describeStats,
  longestGap,
  rollingMean,
  shareTrue,
} from './descriptives';

describe('describe', () => {
  it('ignores nulls rather than treating them as zero', () => {
    const d = describeStats([4, null, 6]);
    expect(d.mean).toBe(5);
    expect(d.n).toBe(2);
    expect(d.ofDays).toBe(3);
  });

  it('reports n alongside every statistic', () => {
    // A mean from 3 days and a mean from 30 must not look alike.
    const d = describeStats([1, 2, 3, null, null, null, null]);
    expect(d.n).toBe(3);
    expect(d.ofDays).toBe(7);
  });

  it('returns all-null for an empty series instead of zeros', () => {
    const d = describeStats([null, null]);
    expect(d).toEqual({
      n: 0,
      ofDays: 2,
      mean: null,
      sd: null,
      min: null,
      max: null,
      median: null,
      iqr: null,
    });
  });

  it('uses the sample SD, and leaves it null at n=1', () => {
    // One observation has unknown spread, not zero spread.
    expect(describeStats([5]).sd).toBeNull();
    // [2,4,4,4,5,5,7,9] has population SD 2 and sample SD ~2.138.
    expect(describeStats([2, 4, 4, 4, 5, 5, 7, 9]).sd).toBeCloseTo(2.1381, 3);
  });

  it('computes median and IQR', () => {
    const d = describeStats([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(d.median).toBe(4.5);
    expect(d.iqr).toBe(3.5);
  });

  it('withholds IQR below four observations', () => {
    // A quartile from three points is arithmetic, not a measure of spread.
    expect(describeStats([1, 2, 3]).iqr).toBeNull();
    expect(describeStats([1, 2, 3, 4]).iqr).not.toBeNull();
  });

  it('reports min and max from the real values', () => {
    const d = describeStats([7, null, 2, 9]);
    expect(d.min).toBe(2);
    expect(d.max).toBe(9);
  });
});

describe('rollingMean', () => {
  it('is null until the window is genuinely full', () => {
    // Averaging a partial window makes the start of the line noisier than the
    // rest while looking equally confident — that is how a chart invents a trend.
    const out = rollingMean([1, 2, 3, 4], 3);
    expect(out.slice(0, 2)).toEqual([null, null]);
    expect(out[2]).toBe(2);
    expect(out[3]).toBe(3);
  });

  it('skips nulls inside a full window rather than counting them as zero', () => {
    expect(rollingMean([4, null, 6], 3, 2)[2]).toBe(5);
  });

  it('reports nothing when a window has too few real values', () => {
    expect(rollingMean([4, null, null], 3, 2)[2]).toBeNull();
  });

  it('keeps the output the same length as the input', () => {
    expect(rollingMean([1, 2, 3, 4, 5], 7)).toHaveLength(5);
  });
});

describe('coverage', () => {
  it('is the share of days with a value', () => {
    expect(coverage([1, null, 3, null])).toEqual({ answered: 2, total: 4, rate: 0.5 });
  });

  it('is null rather than zero for an empty window', () => {
    expect(coverage([]).rate).toBeNull();
  });
});

describe('longestGap', () => {
  it('finds the longest run of missing days', () => {
    // Two different shapes of 50% coverage: this one has a solid hole.
    expect(longestGap([1, null, null, null, 5, null, 7])).toBe(3);
  });

  it('counts a trailing gap', () => {
    expect(longestGap([1, null, null])).toBe(2);
  });

  it('is 0 when nothing is missing', () => {
    expect(longestGap([1, 2, 3])).toBe(0);
  });
});

describe('shareTrue', () => {
  it('is the proportion of true days', () => {
    expect(shareTrue([true, false, true, true])).toBe(0.75);
  });

  it('is null for an empty series', () => {
    expect(shareTrue([])).toBeNull();
  });
});
