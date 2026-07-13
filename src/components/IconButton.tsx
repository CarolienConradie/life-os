import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils/haptics';

interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  size?: number;
  color?: string;
  tone?: 'plain' | 'surface' | 'soft';
  accessibilityLabel?: string;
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
          opacity: disabled ? 0.35 : 1,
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
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
