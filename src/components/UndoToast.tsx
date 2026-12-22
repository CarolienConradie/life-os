import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { motion, radius, spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useResponsive } from '@/hooks/useResponsive';
import { useTabBarHeight } from '@/hooks/useTabBarHeight';
import { useTheme } from '@/hooks/useTheme';
import { useUndoStore } from '@/store/undoStore';
import { USE_NATIVE_DRIVER } from '@/utils/animation';

/**
 * Global toast that surfaces the most recent "undo-able" action. Auto-fades
 * with the store's timeout. Mount once at the top of the app tree.
 */
export function UndoToast() {
  const reduced = useReducedMotion();
  const theme = useTheme();
  const entry = useUndoStore((s) => s.entry);
  const undo = useUndoStore((s) => s.undo);
  const dismiss = useUndoStore((s) => s.dismiss);
  const anim = useRef(new Animated.Value(0)).current;
  const { isWide } = useResponsive();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useTabBarHeight();
  // Above the phone tab bar: a fixed 24pt from the bottom put the toast over
  // the tab icons. Wide screens have no tab bar, only the home indicator.
  const bottom = isWide ? insets.bottom + spacing.xl : tabBarHeight + spacing.md;

  useEffect(() => {
    const target = entry ? 1 : 0;
    // The toast animates up from opacity 0, so it is only visible if the
    // animation completes — and react-native-web does not reliably run
    // `Animated` to completion (see FadeInView). Snap to the final value on
    // web: an un-animated toast is fine, an invisible one silently removes
    // the user's only route back from a delete.
    if (!USE_NATIVE_DRIVER) {
      anim.setValue(target);
      return;
    }
    Animated.timing(anim, {
      toValue: target,
      duration: motion.duration.fast,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [entry, anim]);

  if (!entry) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        {
          bottom,
          opacity: anim,
          // The slide is the motion; the fade is not. Under reduce-motion the
          // toast still fades in so its arrival is noticed, but it does not
          // travel.
          transform: reduced
            ? []
            : [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
        },
      ]}
    >
      <View
        style={[
          styles.toast,
          {
            backgroundColor: theme.colors.text,
            shadowColor: '#000',
          },
        ]}
      >
        <Ionicons
          name={entry.icon as keyof typeof Ionicons.glyphMap}
          size={16}
          color={theme.colors.background}
        />
        <Text variant="body" numberOfLines={1} style={{ flex: 1, color: theme.colors.background }}>
          {entry.message}
        </Text>
        <Pressable
          onPress={undo}
          hitSlop={8}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel="Undo"
        >
          <Text variant="body" style={{ color: theme.colors.accentSoft, fontWeight: '700' }}>
            Undo
          </Text>
        </Pressable>
        {/* `hitSlop` is a no-op on react-native-web, so the close icon was a
            16×18 target there — under the 24px minimum, on a control that
            disappears after a few seconds. A minimum size works on both. */}
        <Pressable
          onPress={dismiss}
          hitSlop={8}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        >
          <Ionicons name="close" size={16} color={theme.colors.background} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: { minWidth: 24, minHeight: 24, alignItems: 'center', justifyContent: 'center' },
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    // Inside the screen's gutters: sized to its message alone, a long one ran
    // past both edges of a 375px phone.
    paddingHorizontal: spacing.lg,
    zIndex: 1000,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.full,
    width: '100%',
    maxWidth: 480,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
});
