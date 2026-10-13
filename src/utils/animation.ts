import { AccessibilityInfo, LayoutAnimation, Platform, UIManager } from 'react-native';

import { useSettingsStore } from '@/store/settingsStore';

// Enable LayoutAnimation on old-architecture Android (no-op elsewhere).
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/**
 * The OS "Reduce Motion" setting, kept in a module variable because
 * `animateLayout` is a plain function called from event handlers, where a hook
 * (`useReducedMotion`) can't reach. Read once at startup and then tracked, so
 * turning the setting on takes effect without a relaunch. Any platform that
 * doesn't answer is treated as "motion is fine", which is the old behaviour.
 */
let reduceMotion = false;

void (async () => {
  try {
    reduceMotion = (await AccessibilityInfo.isReduceMotionEnabled?.()) ?? false;
    AccessibilityInfo.addEventListener?.('reduceMotionChanged', (on) => {
      reduceMotion = on;
    });
  } catch {
    reduceMotion = false;
  }
})();

/**
 * Whether `Animated` may drive this platform's animations natively.
 *
 * **Always use this instead of a literal `useNativeDriver: true`.**
 * react-native-web has no native animation thread, so a native-driven
 * animation there never ticks and the view is frozen at its *initial* value.
 * For anything animating opacity or scale from 0 that means content is
 * permanently invisible (or permanently shrunken) on web — a whole class of
 * bug we hit repeatedly: `FadeInView` (which blanked the dashboard's Up Next
 * section), `UndoToast` (undo silently unavailable), and the habit stepper.
 *
 * SVG props are a separate case: they can't use the native driver on *any*
 * platform, so `ProgressRing` correctly passes `false` outright.
 */
export const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * Animate the next layout commit with a soft ease — used before list mutations
 * (complete, delete, reschedule, sort) so rows settle smoothly rather than
 * snapping. Call immediately before the state update.
 *
 * Does nothing when Reduce Motion is on: this is the app's most frequent
 * animation, and for someone with vestibular sensitivity a list that slides on
 * every tap is exactly what that setting exists to stop. The e-ink preview
 * counts as Reduce Motion, as it does in `useReducedMotion`.
 */
export function animateLayout() {
  if (reduceMotion || useSettingsStore.getState().einkPreview) return;
  LayoutAnimation.configureNext(
    LayoutAnimation.create(
      300,
      LayoutAnimation.Types.easeInEaseOut,
      LayoutAnimation.Properties.opacity,
    ),
  );
}
