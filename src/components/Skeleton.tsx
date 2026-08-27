import React, { useEffect, useRef } from 'react';
import { Animated, DimensionValue, StyleSheet, View, ViewStyle } from 'react-native';

import { motion, radius, spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import { USE_NATIVE_DRIVER } from '@/utils/animation';

interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: ViewStyle;
}

/** A softly pulsing placeholder for content that's still loading. */
export function Skeleton({ width = '100%', height = 16, radius = 8, style }: SkeletonProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const pulse = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    if (reduced) {
      pulse.setValue(0.7);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: motion.duration.ambient,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 0.5,
          duration: motion.duration.ambient,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, pulse]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: theme.colors.backgroundDim,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

/** A card-shaped skeleton with a couple of lines — handy for list placeholders. */
export function SkeletonCard() {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      <Skeleton width={44} height={44} radius={14} />
      <View style={styles.lines}>
        <Skeleton width="70%" height={13} />
        <Skeleton width="40%" height={11} />
      </View>
    </View>
  );
}

/**
 * A stack of card skeletons standing in for a list that hasn't loaded.
 *
 * Screens used to render straight from empty to populated. With a local-first
 * store that is usually instantaneous, so the placeholder is deliberately
 * cheap — but on a cold start or a slow restore it is the difference between a
 * blank screen that looks broken and one that looks busy.
 */
export function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.list}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lines: { flex: 1, gap: spacing.sm },
  list: { gap: spacing.md },
});
