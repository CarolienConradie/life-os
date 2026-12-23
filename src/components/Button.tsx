import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ActivityIndicator, StyleSheet, View, ViewStyle } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { interaction, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils/haptics';

import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'lg' | 'md' | 'sm';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
  testID?: string;
  accessibilityLabel?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  icon,
  loading,
  disabled,
  fullWidth = true,
  style,
  testID,
  accessibilityLabel,
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  // `minHeight`, not `height`. A fixed height clips its own label once the user
  // raises the system text size, and the clipping looks deliberate rather than
  // broken. Paired with vertical padding the control grows with its content.
  // `sm` is 44 rather than its old 38 so the smallest button still meets the
  // 44pt minimum touch target.
  const minHeights: Record<Size, number> = { lg: 54, md: 46, sm: 44 };
  const tones: Record<Variant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: theme.colors.primary, fg: theme.colors.onPrimary },
    secondary: { bg: theme.colors.surface, fg: theme.colors.text, border: theme.colors.border },
    ghost: { bg: 'transparent', fg: theme.colors.textSecondary },
    danger: { bg: theme.colors.dangerSoft, fg: theme.colors.danger },
  };
  const tone = tones[variant];

  return (
    <Pressable
      onPress={() => {
        if (isDisabled) return;
        haptic.light();
        onPress();
      }}
      disabled={isDisabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: minHeights[size],
          backgroundColor: tone.bg,
          borderRadius: theme.radius.lg,
          borderWidth: tone.border ? StyleSheet.hairlineWidth : 0,
          borderColor: tone.border,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          paddingHorizontal: fullWidth ? 16 : 22,
          paddingVertical: theme.spacing.sm,
        },
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tone.fg} />
      ) : (
        <View style={styles.content}>
          {icon && <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={tone.fg} />}
          <Text
            variant={size === 'sm' ? 'bodyStrong' : 'subheading'}
            style={[{ color: tone.fg }, styles.label]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { letterSpacing: 0.1 },
  pressed: {
    opacity: interaction.pressedSurfaceOpacity,
    transform: [{ scale: interaction.pressedScale }],
  },
  disabled: { opacity: interaction.disabledOpacity },
});
