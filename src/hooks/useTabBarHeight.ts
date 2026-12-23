import { PixelRatio } from 'react-native';

import { useBottomPadding } from '@/hooks/useBottomPadding';

const BASE_TAB_HEIGHT = 64;

/**
 * The phone tab bar's height, home indicator included.
 *
 * The bar has to grow with the OS text size or the labels clip against a
 * fixed 64pt. Capped at the same 1.4 ceiling the `label` type variant uses,
 * so a very large system size cannot eat the screen.
 *
 * MainTabs sizes the bar with it. The undo toast, mounted above the navigator
 * where React Navigation's own tab bar height is out of reach, sits on top of
 * it instead of over the tab icons.
 */
export function useTabBarHeight(): number {
  const homeIndicator = useBottomPadding();
  const fontScale = Math.min(PixelRatio.getFontScale(), 1.4);
  return BASE_TAB_HEIGHT * fontScale + homeIndicator;
}
