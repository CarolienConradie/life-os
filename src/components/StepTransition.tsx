import React, { useEffect, useRef } from 'react';
import { Animated, ViewStyle } from 'react-native';

import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { USE_NATIVE_DRIVER } from '@/utils/animation';

/**
 * Cross-fades between the steps of a guided flow.
 *
 * The morning and evening rituals were already paced one prompt per view, but
 * the steps swapped instantly: the whole screen's content was simply replaced,
 * which reads as a jump cut and makes a reflective sequence feel like paging
 * through a form.
 *
 * The two tones exist because the rituals are not the same gesture, and had
 * been moving identically:
 *
 *   `lift`   — morning. Content rises a little as it arrives. Brisk, forward,
 *              the day opening up.
 *   `settle` — evening. Slower, and content descends rather than rises, coming
 *              to rest. No brisk motion at the end of a day.
 *
 * Reduce-motion drops the travel and keeps the fade, which is the substitute
 * for movement rather than something to remove alongside it.
 */
export type StepTone = 'lift' | 'settle';

interface StepTransitionProps {
  /** Changing this re-runs the transition. Usually the step index. */
  stepKey: string | number;
  tone?: StepTone;
  children: React.ReactNode;
  style?: ViewStyle;
}

/** How far content travels, in points. Small — this is a shift, not a slide. */
const TRAVEL = 10;

export function StepTransition({ stepKey, tone = 'lift', children, style }: StepTransitionProps) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: tone === 'settle' ? motion.duration.slow : motion.duration.base,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [stepKey, tone, reduced, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    // Morning rises into place; evening comes down to rest.
    outputRange: [tone === 'settle' ? -TRAVEL : TRAVEL, 0],
  });

  return (
    <Animated.View
      style={[
        style,
        { opacity: progress },
        // Under reduce-motion the fade carries the change on its own.
        reduced ? null : { transform: [{ translateY }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}
