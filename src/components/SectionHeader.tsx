import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

import { Text } from './Text';

interface SectionHeaderProps {
  title: string;
  caption?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Adds a "+" button beside the title — the in-place way to create one of
   *  whatever the section lists, without leaving the screen. */
  onAdd?: () => void;
  /** Accessibility label for the "+" button. Required when `onAdd` is set. */
  addLabel?: string;
}

export function SectionHeader({
  title,
  caption,
  actionLabel,
  onAction,
  onAdd,
  addLabel,
}: SectionHeaderProps) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.titles}>
        <View style={styles.titleLine}>
          <Text variant="heading">{title}</Text>
          {onAdd && (
            <Pressable
              onPress={onAdd}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={addLabel ?? `Add to ${title}`}
              style={({ pressed }) => [
                styles.addBtn,
                { backgroundColor: theme.colors.backgroundDim },
                pressed && { opacity: theme.interaction.pressedOpacity },
              ]}
            >
              <Ionicons name="add" size={16} color={theme.colors.accentDeep} />
            </Pressable>
          )}
        </View>
        {caption && (
          <Text variant="caption" color="textMuted">
            {caption}
          </Text>
        )}
      </View>
      {actionLabel && onAction && (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text variant="bodyStrong" color="accentDeep">
            {actionLabel}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  titles: { gap: spacing['2xs'], flex: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  addBtn: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
