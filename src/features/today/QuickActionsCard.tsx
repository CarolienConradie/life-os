import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

export interface QuickAction {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  tone: string;
  onPress: () => void;
}

interface QuickActionsCardProps {
  actions: QuickAction[];
}

/** A single horizontal row of tappable shortcuts for the most common quick logs. */
export function QuickActionsCard({ actions }: QuickActionsCardProps) {
  const theme = useTheme();
  if (actions.length === 0) return null;
  return (
    <Card padding={8}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {actions.map((action) => (
          <Pressable
            key={action.id}
            onPress={action.onPress}
            testID={`quick-action-${action.id}`}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            style={({ pressed }) => [
              styles.cell,
              { backgroundColor: theme.colors.backgroundDim },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name={action.icon} size={18} color={action.tone} />
            <Text
              variant="caption"
              style={{ color: theme.colors.textSecondary, fontWeight: '600' }}
              numberOfLines={1}
            >
              {action.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  cell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
  },
});
