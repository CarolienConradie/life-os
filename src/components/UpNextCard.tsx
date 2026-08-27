import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { SkipButton } from '@/components/SkipButton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useCompletionGrace } from '@/hooks/useCompletionGrace';
import { useTheme } from '@/hooks/useTheme';

export interface UpNextItem {
  id: string;
  type: 'task' | 'habit' | 'routine' | 'morning' | 'evening' | 'medication';
  title: string;
  subtitle?: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  onPress: () => void;
  onComplete?: () => void;
  /** Optional: renders a `SkipButton` next to the complete control. It opens a
   *  confirmation sheet rather than skipping outright, so the button does not
   *  play the "set aside" confirmation. */
  onSkip?: () => void;
}

interface UpNextCardProps {
  items: UpNextItem[];
}

const TYPE_LABELS: Record<UpNextItem['type'], string> = {
  task: 'Task',
  habit: 'Habit',
  routine: 'Routine',
  morning: 'Ritual',
  evening: 'Ritual',
  medication: 'Medication',
};

export function UpNextCard({ items }: UpNextCardProps) {
  const theme = useTheme();
  // This used to keep its own 300ms copy of the grace logic, which was shorter
  // than the checkbox animation it was meant to cover — so the row left while
  // the tick was still springing. The shared hook owns the timing now.
  const { isCompleting, complete } = useCompletionGrace();

  if (items.length === 0) {
    return (
      <Card padding={20}>
        <View style={styles.emptyRow}>
          <Ionicons name="checkmark-done-circle-outline" size={22} color={theme.colors.success} />
          <Text variant="body" color="textSecondary">
            All caught up — enjoy the moment.
          </Text>
        </View>
      </Card>
    );
  }

  return (
    <View style={styles.list}>
      {items.map((item, i) => {
        const completing = isCompleting(item.id);
        return (
          <Card key={item.id} padding={0}>
            <View style={styles.row} testID={`up-next-item-${item.id}`}>
              <Pressable
                onPress={item.onPress}
                testID={`up-next-item-open-${item.id}`}
                accessibilityLabel={`${TYPE_LABELS[item.type]}: ${item.title}`}
                style={({ pressed }) => [styles.rowContent, pressed && { opacity: 0.7 }]}
              >
                <View style={[styles.iconWrap, { backgroundColor: item.color + '18' }]}>
                  <Ionicons name={item.icon} size={20} color={item.color} />
                </View>
                <View style={styles.textCol}>
                  <Text
                    variant="caption"
                    color="textMuted"
                    style={{ textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 }}
                  >
                    {TYPE_LABELS[item.type]}
                  </Text>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {item.title}
                  </Text>
                  {item.subtitle && (
                    <Text variant="caption" color="textMuted" numberOfLines={1}>
                      {item.subtitle}
                    </Text>
                  )}
                </View>
                {!item.onComplete && (
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textFaint} />
                )}
              </Pressable>
              {item.onSkip && (
                <View style={styles.skipSlot}>
                  <SkipButton
                    onSkip={item.onSkip}
                    label={`Skip ${item.title}`}
                    size={26}
                    defer={false}
                  />
                </View>
              )}
              {item.onComplete && (
                <Checkbox
                  checked={completing}
                  onToggle={() => complete(item.id, () => item.onComplete?.())}
                  size={28}
                  color={item.color}
                  accessibilityLabel={`Complete ${item.title}`}
                />
              )}
            </View>
            {i < items.length - 1 && (
              <View style={[styles.divider, { backgroundColor: theme.colors.borderSoft }]} />
            )}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: spacing.lg,
  },
  rowContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    paddingVertical: spacing['md+'],
    paddingHorizontal: spacing.lg,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1, gap: spacing['2xs'] },
  skipSlot: { marginRight: spacing.sm },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: spacing['8xl'] },
});
