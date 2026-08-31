import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';

import { Text } from './Text';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface ProgressRingProps {
  progress: number; // 0–1
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  /** Override the default label font size (auto-scales with `size` when not given). */
  labelSize?: number;
  caption?: string;
  /** Fill duration. Defaults to the ambient tempo, which suits the big
   *  at-a-glance rings; small interactive rings (the habit stepper) pass a
   *  shorter one so a tap gets an answer rather than a slow sweep. */
  duration?: number;
}

/**
 * Circular progress indicator — the quiet hero of the app. The arc fills with a
 * gentle ease whenever the value changes (and snaps instantly when the user has
 * Reduce Motion enabled).
 */
export function ProgressRing({
  progress,
  size = 76,
  strokeWidth = 7,
  color,
  trackColor,
  label,
  labelSize,
  caption,
  duration = motion.duration.ambient,
}: ProgressRingProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(1, progress));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const anim = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    if (reduced) {
      anim.setValue(clamped);
      return;
    }
    const animation = Animated.timing(anim, {
      toValue: clamped,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // SVG props can't use the native driver
    });
    animation.start();
    return () => animation.stop();
  }, [clamped, reduced, anim, duration]);

  const strokeDashoffset = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor ?? theme.colors.backgroundDim}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color ?? theme.colors.accent}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          fill="none"
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      {label && (
        <View style={{ alignItems: 'center' }}>
          <Text
            variant="subheading"
            style={{
              fontSize: labelSize ?? Math.max(11, Math.round(size * 0.28)),
              lineHeight: labelSize ? labelSize + 2 : Math.max(13, Math.round(size * 0.32)),
              letterSpacing: -0.2,
            }}
          >
            {label}
          </Text>
          {caption && (
            <Text variant="caption" color="textMuted">
              {caption}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}
