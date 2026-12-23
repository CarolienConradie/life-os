import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

import { Button } from './Button';
import { Text } from './Text';

interface EmptyStateProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ icon, title, message, actionLabel, onAction }: EmptyStateProps) {
  const theme = useTheme();

  return (
    <View style={styles.wrap}>
      <View style={[styles.iconWrap, { backgroundColor: theme.colors.backgroundDim }]}>
        <Ionicons name={icon} size={28} color={theme.colors.textMuted} />
      </View>
      <Text variant="heading" heading={2} center>
        {title}
      </Text>
      <Text variant="body" color="textMuted" center style={styles.message}>
        {message}
      </Text>
      {actionLabel && onAction && (
        // In a box of its own: a button sized to its label starts at the left.
        <View>
          <Button label={actionLabel} onPress={onAction} fullWidth={false} size="md" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing['6xl'],
    paddingHorizontal: spacing['2xl'],
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  message: { maxWidth: 280 },
});
