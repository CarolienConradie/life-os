import React, { useState } from 'react';
import { Platform, Pressable, PressableProps, StyleSheet, View, ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/useTheme';

interface CardProps {
  children: React.ReactNode;
  onPress?: PressableProps['onPress'];
  onLongPress?: PressableProps['onLongPress'];
  style?: ViewStyle | ViewStyle[];
  padding?: number;
  elevated?: boolean;
  tone?: 'surface' | 'muted';
}

export function Card({
  children,
  onPress,
  onLongPress,
  style,
  padding = 16,
  elevated = true,
  tone = 'surface',
}: CardProps) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const isWeb = Platform.OS === 'web';

  const base: ViewStyle = {
    backgroundColor: tone === 'muted' ? theme.colors.surfaceMuted : theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    padding,
    ...(elevated ? (theme.shadow.sm as object) : {}),
    ...(isWeb
      ? ({ transition: 'box-shadow 0.2s ease, transform 0.15s ease' } as unknown as ViewStyle)
      : {}),
  };

  const hoverStyle: ViewStyle | object = isWeb && hovered ? { ...(theme.shadow.md as object) } : {};

  const webHoverProps = isWeb
    ? { onMouseEnter: () => setHovered(true), onMouseLeave: () => setHovered(false) }
    : {};

  if (!onPress && !onLongPress) {
    return (
      <View style={[base, hoverStyle, style]} {...webHoverProps}>
        {children}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [base, hoverStyle, pressed && styles.pressed, style]}
      {...webHoverProps}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.92, transform: [{ scale: 0.992 }] },
});
