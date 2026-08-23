import { useCallback, useEffect, useRef, useState } from 'react';

/** Long enough for the stepper's ring to close and read as finished before the
 *  row is allowed to leave. Slightly longer than the checkbox grace because the
 *  ring fills progressively rather than popping. */
const LINGER_MS = 700;

/**
 * Keeps just-resolved ids in a set for a moment after they resolve.
 *
 * Some rows are filtered out of a list by their own data — a habit leaves the
 * Today agenda the instant it hits its target, before its control has finished
 * animating, so the last tap read as the row glitching out rather than being
 * completed. `useCompletionGrace` can't help here: it defers the mutation,
 * which would leave the control looking unresponsive while the user waits.
 *
 * This does the opposite — the mutation lands immediately, so the control
 * animates at once, and the *list* is asked to hold the row a beat longer.
 */
export function useLinger(ms: number = LINGER_MS) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const hold = useCallback(
    (id: string) => {
      const existing = timers.current.get(id);
      if (existing) clearTimeout(existing);
      setIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          setIds((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }, ms),
      );
    },
    [ms],
  );

  return { linger: ids, hold };
}
