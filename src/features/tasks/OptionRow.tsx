import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

/**
 * One of a task's settings, as a line that says what it's set to: "Repeat,
 * Never". Its controls open under it. A form that showed every control at once
 * hid the two that mattered under the ones that didn't.
 */
export function OptionRow({
  icon,
  label,
  value,
  set,
  open,
  onToggle,
  onLayout,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  /** What it's set to, in words, or what it is when it isn't. */
  value: string;
  /** Whether it has been given a value of its own. */
  set: boolean;
  open: boolean;
  onToggle: () => void;
  /** Where it ended up once opened, to bring it into view. */
  onLayout?: (e: LayoutChangeEvent) => void;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View onLayout={onLayout} style={[styles.option, { borderColor: theme.colors.borderSoft }]}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        style={({ pressed }) => [
          styles.row,
          pressed && { opacity: theme.interaction.pressedOpacity },
        ]}
      >
        <Ionicons name={icon} size={18} color={theme.colors.textSecondary} />
        <Text variant="body">{label}</Text>
        <Text
          variant="body"
          color={set ? 'accentDeep' : 'textMuted'}
          numberOfLines={1}
          style={styles.value}
        >
          {value}
        </Text>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={theme.colors.textMuted}
        />
      </Pressable>
      {open && <View style={styles.body}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  option: { borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  value: { flex: 1, textAlign: 'right' },
  body: { paddingBottom: spacing.lg },
});
