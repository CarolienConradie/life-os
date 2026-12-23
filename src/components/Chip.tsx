import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { readableOn } from '@/utils/color';
import { haptic } from '@/utils/haptics';

import { Text } from './Text';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: string; // override accent color
}

/** Compact, tappable pill: used for filters, tags, and selectable options. */
export function Chip({ label, selected, onPress, icon, tone }: ChipProps) {
  const theme = useTheme();
  const fill = tone ?? theme.colors.accentDeep;
  const ink = selected ? readableOn(fill, theme.colors.onPrimary) : theme.colors.textSecondary;

  const body = (
    <View
      style={[
        styles.base,
        {
          backgroundColor: selected ? fill : theme.colors.surface,
          borderColor: selected ? fill : theme.colors.border,
        },
      ]}
    >
      {icon && <Ionicons name={icon} size={14} color={ink} />}
      <Text
        variant="caption"
        style={{
          color: ink,
          fontWeight: '600',
        }}
      >
        {label}
      </Text>
    </View>
  );

  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      // Filter chips carry their on/off state visually only; without this a
      // screen reader cannot tell a selected chip from an unselected one.
      accessibilityState={{ selected: !!selected }}
      onPress={() => {
        haptic.select();
        onPress();
      }}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
