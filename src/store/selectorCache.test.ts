import { memoSelector, memoSelectorByDay } from './selectorCache';

interface S {
  items: number[];
}

describe('memoSelectorByDay', () => {
  afterEach(() => jest.useRealTimers());

  it('recomputes when the calendar day changes even if the data has not', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 6, 20, 12, 0, 0));

    let runs = 0;
    const sel = memoSelectorByDay<S, number>(
      (s) => s.items,
      (s) => {
        runs += 1;
        return s.items.length;
      },
    );
    const state: S = { items: [1, 2] };

    sel(state);
    sel(state);
    expect(runs).toBe(1); // cached within the same day

    // Roll over midnight with the *same* array reference. A plain memoSelector
    // would keep serving the stale value — this is the bug that left yesterday's
    // tasks showing as due today.
    jest.setSystemTime(new Date(2026, 6, 21, 0, 1, 0));
    sel(state);
    expect(runs).toBe(2);
  });

  it('still caches on a stable reference within one day', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 6, 20, 8, 0, 0));

    let runs = 0;
    const sel = memoSelectorByDay<S, number[]>(
      (s) => s.items,
      (s) => {
        runs += 1;
        return [...s.items];
      },
    );
    const state: S = { items: [1] };

    const a = sel(state);
    const b = sel(state);
    // Referentially stable — an unstable result would loop Zustand consumers.
    expect(a).toBe(b);
    expect(runs).toBe(1);
  });

  it('recomputes when the source reference changes', () => {
    let runs = 0;
    const sel = memoSelectorByDay<S, number>(
      (s) => s.items,
      (s) => {
        runs += 1;
        return s.items.length;
      },
    );
    sel({ items: [1] });
    sel({ items: [1, 2] });
    expect(runs).toBe(2);
  });
});

describe('memoSelector', () => {
  it('caches on the source reference', () => {
    let runs = 0;
    const sel = memoSelector<S, number>(
      (s) => s.items,
      (s) => {
        runs += 1;
        return s.items.length;
      },
    );
    const state: S = { items: [1] };
    sel(state);
    sel(state);
    expect(runs).toBe(1);
  });
});
