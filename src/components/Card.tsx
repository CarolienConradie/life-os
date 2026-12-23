import React, { useState } from 'react';
import { Platform, PressableProps, StyleSheet, View, ViewStyle } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { interaction } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils/haptics';

interface CardProps {
  children: React.ReactNode;
  onPress?: PressableProps['onPress'];
  onLongPress?: PressableProps['onLongPress'];
  style?: ViewStyle | ViewStyle[];
  padding?: number;
  elevated?: boolean;
  tone?: 'surface' | 'muted';
  /** Accessible name. Only meaningful when the card is pressable: an
   *  interactive card is announced as a button and needs something to say. */
  accessibilityLabel?: string;
  /** It has buttons in it: see `Pressable`. Needs the label. */
  holdsControls?: boolean;
}

export function Card({
  children,
  onPress,
  onLongPress,
  style,
  padding = 16,
  elevated = true,
  tone = 'surface',
  accessibilityLabel,
  holdsControls,
}: CardProps) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const isWeb = Platform.OS === 'web';

  const base: ViewStyle = {
    backgroundColor: tone === 'muted' ? theme.colors.surfaceMuted : theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: theme.borderWidth.panel,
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
    return <View style={[base, style]}>{children}</View>;
  }

  return (
    <Pressable
      // A pressable Card was the one interactive primitive with no tactile
      // response: tapping a card felt inert next to tapping a button, which
      // read as the card not being tappable at all.
      onPress={(e) => {
        haptic.light();
        onPress?.(e);
      }}
      onLongPress={onLongPress}
      delayLongPress={350}
      // A pressable Card was previously announced as plain text, so a whole
      // class of tappable surface was invisible to a screen reader.
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      holdsControls={holdsControls}
      style={({ pressed }) => [base, hoverStyle, pressed && styles.pressed, style]}
      {...webHoverProps}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: interaction.pressedSurfaceOpacity,
    transform: [{ scale: interaction.pressedScale }],
  },
});
