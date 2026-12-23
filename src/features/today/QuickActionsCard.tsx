import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

export interface QuickAction {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}

export interface QuickActionGroup {
  id: string;
  /** Shown above the row. Keep it to a word. */
  label: string;
  actions: QuickAction[];
}

interface QuickActionsCardProps {
  groups: QuickActionGroup[];
}

/**
 * Tappable shortcuts, grouped by what kind of act they are.
 *
 * This was one undifferentiated row of six, which mixed *capturing* something
 * (a task, a habit) with *recording how you are* (a check-in, a reflection):
 * three kinds of thing you scan past looking for one. Two short labelled rows
 * cost a line of type and let you look at only the half you came for.
 */
export function QuickActionsCard({ groups }: QuickActionsCardProps) {
  const theme = useTheme();
  const present = groups.filter((g) => g.actions.length > 0);
  if (present.length === 0) return null;
  return (
    <Card padding={12} style={styles.card}>
      {present.map((group) => (
        <View key={group.id} style={styles.group}>
          <Text variant="caption" color="textMuted" style={styles.groupLabel}>
            {group.label}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.row}
          >
            {group.actions.map((action) => (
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
                <Ionicons name={action.icon} size={18} color={theme.colors.textSecondary} />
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
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing['md+'] },
  group: { gap: spacing.xs },
  groupLabel: { fontWeight: '600', paddingHorizontal: spacing.xs },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  cell: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
  },
});
