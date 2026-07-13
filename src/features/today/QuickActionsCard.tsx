import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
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

/** A grid of small, tappable shortcuts for the most common quick logs. */
export function QuickActionsCard({ actions }: QuickActionsCardProps) {
  const theme = useTheme();
  if (actions.length === 0) return null;
  return (
    <Card padding={12}>
      <View style={styles.grid}>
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
            <View style={[styles.iconWrap, { backgroundColor: action.tone + '22' }]}>
              <Ionicons name={action.icon} size={20} color={action.tone} />
            </View>
            <Text
              variant="caption"
              style={{ color: theme.colors.textSecondary, fontWeight: '600', textAlign: 'center' }}
              numberOfLines={2}
            >
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cell: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 92,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 14,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
