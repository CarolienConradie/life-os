import { useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, type ViewStyle } from 'react-native';

import { motion } from '@/constants/theme';

/** How far down, or how fast, a tray has to be pulled for it to close. */
const CLOSE_DISTANCE = 90;
const CLOSE_SPEED = 0.8;
/** Past the tray's own slide out, so it isn't seen jumping back on the way. */
const SETTLE_MS = 300;

/**
 * Pulling a tray down by its top to close it. The handle drawn there says it
 * can be pulled, and until now it could not.
 *
 * A pull that is let go early goes back. So does one that asked to close and
 * was refused, because there were changes to keep.
 */
export function useSheetDrag(onClose: () => void) {
  const [offset, setOffset] = useState(0);
  const [held, setHeld] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => g.dy > 6 && g.dy > Math.abs(g.dx),
        onPanResponderGrant: () => setHeld(true),
        onPanResponderMove: (_e, g) => setOffset(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          setHeld(false);
          if (g.dy < CLOSE_DISTANCE && g.vy < CLOSE_SPEED) return setOffset(0);
          close.current();
          setTimeout(() => setOffset(0), SETTLE_MS);
        },
        onPanResponderTerminate: () => {
          setHeld(false);
          setOffset(0);
        },
      }),
    [],
  );

  const style: ViewStyle = { transform: [{ translateY: offset }] };
  // Eases back when let go; follows the finger exactly while held.
  const ease =
    Platform.OS === 'web' && !held
      ? ({
          transitionProperty: 'transform',
          transitionDuration: `${motion.duration.fast}ms`,
        } as unknown as ViewStyle)
      : null;
  return { handlers: responder.panHandlers, style: [style, ease] };
}
