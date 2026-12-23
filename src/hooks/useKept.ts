import { useEffect, useRef } from 'react';

/**
 * What a tray is about, kept while the tray slides away.
 *
 * Deleting it, here or from the form opened over it, calls `onGone` for the
 * tray to close, and leaves the last of it on screen on the way out instead of
 * "no longer available". Null only when it was never there.
 */
export function useKept<T>(value: T | null | undefined, onGone: () => void): T | null {
  const last = useRef<T | null>(null);
  if (value) last.current = value;
  const gone = !value && last.current !== null;
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);
  return value ?? last.current;
}
