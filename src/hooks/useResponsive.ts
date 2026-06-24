import { useState, useEffect } from 'react';
import { Dimensions, Platform } from 'react-native';

const BREAKPOINT_MD = 768;
const BREAKPOINT_LG = 1024;

export interface Responsive {
  isWeb: boolean;
  isWide: boolean;
  isDesktop: boolean;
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
    width,
  };
}
