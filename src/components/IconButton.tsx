import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, ViewStyle } from 'react-native';

import { interaction, radius } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils/haptics';

interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  size?: number;
  color?: string;
  tone?: 'plain' | 'surface' | 'soft';
  /**
   * Required, not optional. An icon-only control has no text for a screen
   * reader to fall back on, so an unlabelled one is announced as bare "button".
   * 57 of 70 call sites were shipping exactly that. Making the prop required
   * turns the whole class of bug into a compile error rather than something
   * that has to be caught in review every time.
   */
  accessibilityLabel: string;
  style?: ViewStyle;
  disabled?: boolean;
}

export function IconButton({
  icon,
  onPress,
  size = 22,
  color,
  tone = 'plain',
  accessibilityLabel,
  style,
  disabled = false,
}: IconButtonProps) {
  const theme = useTheme();

  const backgrounds: Record<string, string> = {
    plain: 'transparent',
    surface: theme.colors.surface,
    soft: theme.colors.backgroundDim,
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => {
        if (disabled) return;
        haptic.light();
        onPress();
      }}
      hitSlop={8}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: backgrounds[tone],
          borderColor: tone === 'surface' ? theme.colors.border : 'transparent',
          borderWidth: tone === 'surface' ? StyleSheet.hairlineWidth : 0,
          opacity: disabled ? interaction.disabledOpacity : 1,
        },
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color ?? theme.colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    // 44pt: hitSlop does nothing on the web, so the box itself is the target.
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: interaction.pressedOpacity },
});
