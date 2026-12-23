import {
  StackActions,
  useNavigation,
  useNavigationState,
  useRoute,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { isSheetRoute } from '@/navigation/sheetRoutes';
import type { AppStackParamList } from '@/navigation/types';

/** As long as `SheetOrModal` takes to slide out. */
const SLIDE_OUT_MS = 250;

/**
 * For a screen that is a tray (`navigation/sheetRoutes.ts`): whether it shows,
 * and how to leave it.
 *
 * `close` lets it slide away first and only then goes back. Going back at once
 * removes the screen, and the tray would blink out where every other one
 * slides. It hides while a full screen is open over it, since a tray is drawn
 * above everything, and is there again on the way back.
 */
export function useSheetRoute(): { visible: boolean; close: () => void } {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { key } = useRoute();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(true);
  const covered = useNavigationState((s) =>
    s.routes.slice(s.routes.findIndex((r) => r.key === key) + 1).some((r) => !isSheetRoute(r.name)),
  );

  // The stack this is in, when something has opened over it.
  const buriedIn = useNavigationState((s) =>
    s.routes[s.routes.length - 1]?.key === key ? null : s.key,
  );
  const buried = useRef(buriedIn);
  buried.current = buriedIn;

  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (leaving.current) clearTimeout(leaving.current);
    },
    [],
  );
  const close = useCallback(() => {
    if (leaving.current) return;
    setOpen(false);
    leaving.current = setTimeout(
      () => {
        // Closed as something else was opening over it: going back would take
        // that away and leave this, invisible, over everything. Take out this one.
        if (buried.current)
          navigation.dispatch({ ...StackActions.pop(1), source: key, target: buried.current });
        // Opened from a reminder there may be nothing to go back to.
        else if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate('Tabs', { screen: 'Tasks' });
      },
      reduced ? 0 : SLIDE_OUT_MS,
    );
  }, [navigation, reduced, key]);

  return { visible: open && !covered, close };
}
