import { useRef } from 'react';
import { Platform } from 'react-native';

import { createFocusReturn, focusDocument, type FocusReturn } from '@/utils/focusReturn';

/**
 * Notes what had keyboard focus when an overlay opens, so `restore()` can give
 * it back on close. Read during render on purpose: see `utils/focusReturn`.
 */
export function useFocusReturn(visible: boolean): FocusReturn {
  const focusReturn = useRef(createFocusReturn()).current;
  const wasOpen = useRef(false);
  if (Platform.OS === 'web' && visible && !wasOpen.current) focusReturn.capture(focusDocument());
  wasOpen.current = visible;
  return focusReturn;
}
