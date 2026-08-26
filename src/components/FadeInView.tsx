import React, { useEffect, useRef } from 'react';
import { Animated, Easing, ViewStyle } from 'react-native';

import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { USE_NATIVE_DRIVER } from '@/utils/animation';

interface FadeInViewProps {
  children: React.ReactNode;
  delay?: number;
  /** Initial downward offset, in px. */
  offset?: number;
  style?: ViewStyle | ViewStyle[];
}

/**
 * Fades + lifts its children into place on mount. Used to stagger dashboard
 * sections for a calm, composed entrance.
 *
 * Renders instantly — no animation — when Reduce Motion is on, **and on web**.
 *
 * The web case is a correctness guard, not a preference. This view starts at
 * `opacity: 0`, so the content is only visible if the animation actually
 * finishes. react-native-web does not reliably run `Animated` to completion:
 * with the native driver it never ticks at all, and even on the JS driver we
 * measured this wrapper stranded at `opacity: 0.07`, which blanked the
 * dashboard's entire "Up next" section. An entrance flourish is never worth a
 * chance of invisible content, so on web we skip straight to the final state.
 */
export function FadeInView({ children, delay = 0, offset = 10, style }: FadeInViewProps) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(offset)).current;

  useEffect(() => {
    if (reduced || !USE_NATIVE_DRIVER) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    const animation = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: motion.duration.deliberate,
        delay,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: motion.duration.deliberate,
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
