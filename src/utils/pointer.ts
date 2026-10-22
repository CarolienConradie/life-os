import { Platform } from 'react-native';

/**
 * A mouse or trackpad is the main pointer: a laptop, not a phone or a tablet's
 * touch. Read once, at load; it doesn't change under a page.
 */
export const hasMouse =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(pointer: fine)').matches;
