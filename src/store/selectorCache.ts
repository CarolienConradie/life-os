import { todayISO } from '@/utils';

/**
 * Zustand v5 re-renders a component whenever its selector returns a new
 * reference, so a selector that derives a fresh array/object on every call
 * (`.filter`, `.map`, `.sort`, spread, `{ … }`) drives the host into an infinite
 * update loop — "Maximum update depth exceeded".
 *
 * `memoSelector` keeps the derived value referentially stable until the slice it
 * reads from actually changes. Because every store here updates its arrays
 * immutably (`set({ items: next })`), a changed source reference is exactly when
 * the derived value can differ — so this is correct, not just an optimisation.
 *
 * For non-curried selectors only (one cache slot, keyed on the latest source —
 * fine because every consumer reads the same current store state). Curried
 * selectors that take a parameter handle their own per-argument caching.
 */
export function memoSelector<S, R>(getSource: (s: S) => unknown, derive: (s: S) => R): (s: S) => R {
  const NONE = Symbol('none');
  let lastSrc: unknown = NONE;
  let lastResult: R;
  return (s: S): R => {
    const src = getSource(s);
    if (src !== lastSrc) {
      lastSrc = src;
      lastResult = derive(s);
    }
    return lastResult;
  };
}

/**
 * `memoSelector` for derivations that also depend on **today's date**.
 *
 * A plain `memoSelector` keys only on the source array, which is wrong for
 * anything asking "is this due today?": the answer changes at midnight even
 * though no data changed. The cached value would then stay stale until an
 * unrelated write happened to swap the array reference — which is exactly why
 * yesterday's tasks kept showing as due today.
 *
 * Including the date in the cache key means the derivation re-runs on the first
 * read after a rollover. Pair it with `useTodayStore` so consumers are actually
 * re-rendered at the boundary rather than waiting for the next unrelated read.
 */
export function memoSelectorByDay<S, R>(
  getSource: (s: S) => unknown,
  derive: (s: S) => R,
): (s: S) => R {
  const NONE = Symbol('none');
  let lastSrc: unknown = NONE;
  let lastDay = '';
  let lastResult: R;
  return (s: S): R => {
    const src = getSource(s);
    const day = todayISO();
    if (src !== lastSrc || day !== lastDay) {
      lastSrc = src;
      lastDay = day;
      lastResult = derive(s);
    }
    return lastResult;
  };
}
