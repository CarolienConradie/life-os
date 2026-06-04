import React from 'react';
import {
  Pressable,
  PressableProps,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';

import { useTheme } from '@/hooks/useTheme';

interface CardProps {
  children: React.ReactNode;
  onPress?: PressableProps['onPress'];
  style?: ViewStyle | ViewStyle[];
  padding?: number;
  elevated?: boolean;
  tone?: 'surface' | 'muted';
}

/**
 * The app's signature surface — softly rounded, hairline-bordered, gently
 * lifted. Becomes pressable (with a subtle press state) when `onPress` is set.
 */
export function Card({
  children,
  onPress,
  style,
  padding = 16,
  elevated = true,
  tone = 'surface',
}: CardProps) {
  const theme = useTheme();

  const base: ViewStyle = {
    backgroundColor: tone === 'muted' ? theme.colors.surfaceMuted : theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    padding,
    ...(elevated ? (theme.shadow.sm as object) : {}),
  };

  if (!onPress) {
    return <View style={[base, style]}>{children}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [base, pressed && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.92, transform: [{ scale: 0.992 }] },
});
