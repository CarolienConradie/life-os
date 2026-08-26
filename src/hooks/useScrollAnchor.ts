import { useCallback, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

/** How long to hold the offset — long enough to cover the re-sort + focus restore. */
const PIN_DURATION_MS = 250;

/**
 * Keeps a screen's scroll position steady across a list re-order.
 *
 * Skipping or completing a habit re-sorts the list so the row drops to the
 * bottom. On web the closing sheet then restores focus to that row, and the
 * browser scrolls the (now bottom-most) element into view — the page jumps to
 * the end of the list and the user has to scroll back up every time.
 *
 * `preserveScroll()` snapshots the current offset and re-pins it for a few
 * frames, which covers the re-render, the layout animation and the focus
 * restore. Spread `anchorProps` onto the `Screen` (or `ScrollView`) whose
 * position should stay put.
 */
export function useScrollAnchor() {
  const scrollRef = useRef<ScrollView>(null);
  const offset = useRef(0);
  const pinning = useRef(false);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Ignore the scroll events our own pinning generates, otherwise a stray
    // jump would be recorded as the new resting offset.
    if (pinning.current) return;
    offset.current = e.nativeEvent.contentOffset.y;
  }, []);

  const preserveScroll = useCallback(() => {
    const y = offset.current;
    const until = Date.now() + PIN_DURATION_MS;
    pinning.current = true;
    const pin = () => {
      scrollRef.current?.scrollTo({ y, animated: false });
      if (Date.now() < until) {
        requestAnimationFrame(pin);
      } else {
        pinning.current = false;
      }
    };
    requestAnimationFrame(pin);
  }, []);

  return {
    preserveScroll,
    anchorProps: { scrollRef, onScroll, scrollEventThrottle: 16 },
  };
}
