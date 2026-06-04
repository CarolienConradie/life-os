import { LayoutAnimation, Platform, UIManager } from 'react-native';

// Enable LayoutAnimation on old-architecture Android (no-op elsewhere).
if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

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
      LayoutAnimation.Properties.opacity
    )
  );
}
