import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import { USE_NATIVE_DRIVER } from '@/utils/animation';

/** How long the acknowledgement plays before the row is allowed to leave.
 *  Matches `useCompletionGrace` so a skipped row and a completed one exit on
 *  the same rhythm. */
export const SKIP_GRACE_MS = 450;

interface SkipButtonProps {
  onSkip: () => void;
  /** Announced label, e.g. "Skip morning today". */
  label: string;
  size?: number;
  /** Muted by default; pass a tone to tint the confirmation fill. */
  color?: string;
  /**
   * Whether pressing this *is* the skip.
   *
   * `true` (default) — the row is about to disappear, so the button fills in
   * and holds for `SKIP_GRACE_MS` before handing over, letting the gesture
   * finish on screen.
   *
   * `false` — the press only opens a confirmation sheet. Filling in would
   * claim something that hasn't happened yet, and delaying would just make the
   * sheet feel slow, so the button gives the press nudge and gets out of the
   * way.
   */
  defer?: boolean;
}

/**
 * Skip control with a visible send-off.
 *
 * Skipping used to be the one interaction with no feedback at all: the row
 * simply vanished, which reads as a glitch rather than a decision. Choosing
 * *not* to do something is still a choice worth acknowledging, so this mirrors
 * the checkbox — a fill sweeps in, the arrow nudges forward and settles into a
 * "set aside" state — and only then hands control back to the caller.
 *
 * Sound and haptics are deliberately *not* fired here. The stores own that (see
 * `fireCompletionFeedback`), so a skip is heard once, whether it came from this
 * button, a confirmation sheet, or a surface written later.
 */
export function SkipButton({ onSkip, label, size = 30, color, defer = true }: SkipButtonProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const tone = color ?? theme.colors.textMuted;

  const [skipping, setSkipping] = useState(false);
  const fill = useRef(new Animated.Value(0)).current;
  const nudge = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const handlePress = () => {
    if (defer && fired.current) return;
    fired.current = true;
    if (defer) setSkipping(true);

    if (!reduced) {
      Animated.parallel([
        // The fill is the "it's done" claim, so only a real skip gets it.
        ...(defer
          ? [
              Animated.timing(fill, {
                toValue: 1,
                duration: motion.duration.fast,
                easing: Easing.out(Easing.quad),
                useNativeDriver: false,
              }),
            ]
          : []),
        // The arrow travels the way the action does — forward, past it.
        Animated.sequence([
          Animated.timing(nudge, {
            toValue: 5,
            duration: motion.duration.fast,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.spring(nudge, {
            toValue: 0,
            friction: 6,
            tension: 120,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.sequence([
          Animated.timing(scale, {
            toValue: 1.18,
            duration: motion.duration.fast,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.spring(scale, {
            toValue: 1,
            friction: 5,
            tension: 110,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]).start();
    }

    if (!defer || reduced) {
      onSkip();
      if (!defer) fired.current = false;
      return;
    }
    timer.current = setTimeout(onSkip, SKIP_GRACE_MS);
  };

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: skipping }}
      aria-disabled={skipping}
      disabled={skipping}
    >
      <Animated.View
        style={[
          styles.base,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            transform: [{ scale }],
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: size / 2, backgroundColor: tone, opacity: fill },
          ]}
        />
        <Animated.View style={{ transform: [{ translateX: nudge }] }}>
          <Ionicons
            name="play-skip-forward"
            size={size * 0.52}
            color={skipping ? theme.colors.onPrimary : theme.colors.textFaint}
          />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
});
