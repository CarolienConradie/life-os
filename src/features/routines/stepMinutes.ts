/**
 * A step's length after one press of − or +: by the minute up to ten, then by
 * five.
 *
 * It went in fives only, so a 1–3 minute step — "Put phone away", "Glass of
 * water", the demo's own — could not be made, and pressing − then + on a
 * three-minute step turned it into five. Short steps are where minutes matter;
 * past ten, a five-minute grain is what a person actually plans in. A length
 * between fives (12, from before) moves to the next five.
 *
 * Undefined means "no length set", which is what zero reads as.
 */
export function nudgeStepMinutes(
  current: number | undefined,
  direction: 1 | -1,
): number | undefined {
  const now = current ?? 0;
  const next =
    direction === 1
      ? now < 10
        ? now + 1
        : (Math.floor(now / 5) + 1) * 5
      : now <= 10
        ? now - 1
        : (Math.ceil(now / 5) - 1) * 5;
  return next > 0 ? next : undefined;
}
