import React, { useEffect, useRef } from 'react';
import { Animated, Easing, ViewStyle } from 'react-native';

import { useReducedMotion } from '@/hooks/useReducedMotion';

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
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 420,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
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
