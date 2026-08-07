import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a just-completed row stays mounted while its checkbox plays the
 *  check animation before the store mutation removes it. Must cover the full
 *  Checkbox check sequence (~200ms fill + checkmark pop) with margin. */
const GRACE_MS = 400;

/**
 * Keeps a just-completed row mounted until its checkbox animation has visibly
 * finished. `complete(id, action)` flips the row into the "completing" state
 * immediately (so the Checkbox renders checked and animates), then defers
 * `action` — the store mutation that removes the row — by `GRACE_MS`. Without
 * the delay, the row unmounts on the next render and the check never plays.
 */
export function useCompletionGrace() {
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set());
  const completingRef = useRef<Set<string>>(new Set());
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const isCompleting = useCallback((id: string) => completingIds.has(id), [completingIds]);

  const complete = useCallback((id: string, action: () => void) => {
    if (completingRef.current.has(id)) return;
    completingRef.current.add(id);
    setCompletingIds((prev) => new Set(prev).add(id));
    const handle = setTimeout(() => {
      timers.current.delete(handle);
      completingRef.current.delete(id);
      setCompletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      action();
    }, GRACE_MS);
    timers.current.add(handle);
  }, []);

  return { isCompleting, complete };
}
