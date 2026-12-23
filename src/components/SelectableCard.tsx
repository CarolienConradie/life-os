import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils/haptics';

import { Text } from './Text';

interface SelectableCardProps {
  title: string;
  description?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  selected: boolean;
  onPress: () => void;
}

/**
 * Multi-select tile used throughout onboarding. Selection is communicated with
 * an accent border, soft tint, and a check: calm, never loud.
 */
export function SelectableCard({
  title,
  description,
  icon,
  selected,
  onPress,
}: SelectableCardProps) {
  const theme = useTheme();

  return (
    <Pressable
      // Multi-select tile: `checkbox` is the honest role, since choosing one
      // does not deselect the others. The description joins the name so the
      // tile reads as one unit rather than two unrelated strings.
      accessibilityRole="checkbox"
      accessibilityLabel={description ? `${title}. ${description}` : title}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: selected ? theme.colors.accentSoft : theme.colors.surface,
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          borderRadius: theme.radius.lg,
        },
        pressed && styles.pressed,
      ]}
    >
      {icon && (
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: selected ? theme.colors.accentDeep : theme.colors.backgroundDim },
          ]}
        >
          <Ionicons
            name={icon}
            size={18}
            color={selected ? theme.colors.onPrimary : theme.colors.textSecondary}
          />
        </View>
      )}
      <View style={styles.body}>
        <Text variant="bodyStrong">{title}</Text>
        {description && (
          <Text variant="caption" color="textMuted">
            {description}
          </Text>
        )}
      </View>
      <View
        style={[
          styles.check,
          {
            borderColor: selected ? theme.colors.accentDeep : theme.colors.controlBorder,
            backgroundColor: selected ? theme.colors.accentDeep : 'transparent',
          },
        ]}
      >
        {selected && <Ionicons name="checkmark" size={14} color={theme.colors.onPrimary} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    padding: spacing['md+'],
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.9 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: spacing['2xs'] },
  check: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
