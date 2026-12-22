import { useContext } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

/**
 * Bottom padding for something that sits on the screen's bottom edge: the home
 * indicator's height, or `min` on a device without one.
 *
 * Put it inside the coloured surface (a sheet, a footer, the tab bar), so the
 * surface reaches the edge and only what is on it keeps clear. Padding around
 * the surface leaves an empty band under it.
 */
export function useBottomPadding(min = 0): number {
  return Math.max(useContext(SafeAreaInsetsContext)?.bottom ?? 0, min);
}
