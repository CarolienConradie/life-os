import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

export interface DomainFoldRow {
  id: string;
  /** Ionicon glyph shown in the leading tile. */
  icon: keyof typeof Ionicons.glyphMap;
  name: string;
  /** Right-aligned status (counts, streaks, "day 12"…). Kept short. */
  status?: string;
  onPress?: () => void;
}

/**
 * A compact accordion of "at-a-glance" domain rows — Goals, Cycle, Right-now
 * routine, and any other section that doesn't need to live open on the
 * Dashboard. Each row is one line: icon, name, status, chevron. Tapping
 * navigates to the full destination (the row itself is the affordance).
 *
 * Replaces the current stack of expanded per-domain sections; the Dashboard
 * stays scannable and the same information is one tap away.
 */
export const DomainFold = memo(function DomainFold({ rows }: { rows: DomainFoldRow[] }) {
  const theme = useTheme();

  if (rows.length === 0) return null;

  return (
    <Card padding={4} style={styles.card}>
      {rows.map((row, i) => (
        <Pressable
          key={row.id}
          onPress={row.onPress}
          disabled={!row.onPress}
          accessibilityRole={row.onPress ? 'button' : undefined}
          accessibilityLabel={row.status ? `${row.name}, ${row.status}` : row.name}
          style={({ pressed }) => [
            styles.row,
            i > 0 && {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.border,
            },
            pressed && row.onPress ? { opacity: 0.75 } : null,
          ]}
        >
          <View style={[styles.tile, { backgroundColor: theme.colors.backgroundDim }]}>
            <Ionicons name={row.icon} size={16} color={theme.colors.textMuted} />
          </View>
          <Text variant="body" style={[styles.name, { color: theme.colors.text }]}>
            {row.name}
          </Text>
          {row.status ? (
            <Text variant="caption" color="textMuted" style={styles.status}>
              {row.status}
            </Text>
          ) : null}
          {row.onPress && (
            <Ionicons
              name="chevron-forward"
              size={14}
              color={theme.colors.textFaint}
              style={styles.chev}
            />
          )}
        </Pressable>
      ))}
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radius.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
  },
  tile: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    flex: 1,
    fontWeight: '500',
  },
  status: {
    fontVariant: ['tabular-nums'],
  },
  chev: {
    marginLeft: spacing['xs+'],
  },
});
