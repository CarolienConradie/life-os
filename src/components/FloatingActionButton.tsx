import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View, ViewStyle } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';

import { Text } from './Text';

interface FabAction {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}

interface FloatingActionButtonProps {
  primary: FabAction;
  actions?: FabAction[];
}

/**
 * Desktop-only floating action button. Shows a single primary action by default,
 * with optional secondary actions revealed on hover/click in a small fan menu.
 * Hidden on mobile (which already has a header + button).
 */
export function FloatingActionButton({ primary, actions = [] }: FloatingActionButtonProps) {
  const theme = useTheme();
  const { isWide } = useResponsive();
  const [open, setOpen] = useState(false);
  const isWeb = Platform.OS === 'web';

  if (!isWide || !isWeb) return null;

  const hasMore = actions.length > 0;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      {open && hasMore && (
        <View style={styles.menu}>
          {actions.map((a) => (
            <Pressable
              key={a.label}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              onPress={() => {
                setOpen(false);
                a.onPress();
              }}
              style={({ pressed }) => [
                styles.actionItem,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  ...(theme.shadow.md as object),
                },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name={a.icon} size={16} color={theme.colors.text} />
              <Text variant="bodyStrong">{a.label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <Pressable
        onPress={() => {
          if (hasMore) setOpen((v) => !v);
          else primary.onPress();
        }}
        onLongPress={() => hasMore && setOpen(true)}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: theme.colors.primary,
            ...(theme.shadow.lg as object),
          },
          pressed && { opacity: 0.9, transform: [{ scale: 0.96 }] },
        ]}
        accessibilityLabel={primary.label}
      >
        <Ionicons name={open ? 'close' : primary.icon} size={26} color={theme.colors.onPrimary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: (Platform.OS === 'web' ? 'fixed' : 'absolute') as ViewStyle['position'],
    bottom: 28,
    right: 28,
    alignItems: 'flex-end',
    gap: spacing['sm+'],
    zIndex: 100,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menu: {
    gap: spacing.sm,
    alignItems: 'flex-end',
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing['sm+'],
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
