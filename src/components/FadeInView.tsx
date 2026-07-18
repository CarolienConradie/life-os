import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, ViewStyle } from 'react-native';

import { useReducedMotion } from '@/hooks/useReducedMotion';

/**
 * react-native-web cannot drive Animated on the native thread, so a
 * `useNativeDriver: true` opacity/transform animation there never ticks and the
 * view is left frozen at its *initial* value (opacity 0) — permanently
 * invisible. Use the JS driver on web, the native driver everywhere else.
 */
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

interface FadeInViewProps {
  children: React.ReactNode;
  delay?: number;
  /** Initial downward offset, in px. */
  offset?: number;
  style?: ViewStyle | ViewStyle[];
}

/**
 * Fades + lifts its children into place on mount. Used to stagger dashboard
 * sections for a calm, composed entrance. Honours Reduce Motion (renders
 * instantly with no animation).
 */
export function FadeInView({ children, delay = 0, offset = 10, style }: FadeInViewProps) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offset)).current;

  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    const animation = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 420,
        delay,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 420,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [reduced, delay, opacity, translateY]);

  return (
    <Animated.View style={[{ opacity, transform: [{ translateY }] }, style]}>
      {children}
    </Animated.View>
  );
}
