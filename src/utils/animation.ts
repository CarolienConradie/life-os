import { LayoutAnimation, Platform, UIManager } from 'react-native';

// Enable LayoutAnimation on old-architecture Android (no-op elsewhere).
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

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
 */
export function animateLayout() {
  LayoutAnimation.configureNext(
    LayoutAnimation.create(
      220,
      LayoutAnimation.Types.easeInEaseOut,
      LayoutAnimation.Properties.opacity,
    ),
  );
}
