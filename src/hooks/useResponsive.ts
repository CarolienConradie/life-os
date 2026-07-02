import { useState, useEffect } from 'react';
import { Dimensions, Platform } from 'react-native';

const BREAKPOINT_MD = 768;
const BREAKPOINT_LG = 1024;

const isMobileDevice =
  Platform.OS === 'web' &&
  typeof navigator !== 'undefined' &&
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

export interface Responsive {
  isWeb: boolean;
  isWide: boolean;
  isDesktop: boolean;
  /** 768–1023px: two-column content but no permanent sidebar. */
  isTablet: boolean;
  isMobileWeb: boolean;
  width: number;
}

export function useResponsive(): Responsive {
  const [width, setWidth] = useState(Dimensions.get('window').width);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      setWidth(window.width);
    });
    return () => sub.remove();
  }, []);

  const isWeb = Platform.OS === 'web';
  return {
    isWeb,
    isWide: isWeb && width >= BREAKPOINT_MD,
    isDesktop: isWeb && width >= BREAKPOINT_LG,
    isTablet: isWeb && width >= BREAKPOINT_MD && width < BREAKPOINT_LG,
    isMobileWeb: isWeb && isMobileDevice,
    width,
  };
}
