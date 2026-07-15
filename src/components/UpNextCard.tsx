import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { Text } from '@/components/Text';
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
  /** Optional: renders a subtle skip button (dashed circle) next to complete. */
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
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set());
  const rowAnims = useRef<Map<string, Animated.Value>>(new Map());
  const completingRef = useRef<Set<string>>(new Set());

  const handleComplete = useCallback((item: UpNextItem) => {
    if (completingRef.current.has(item.id)) return;
    completingRef.current.add(item.id);
    setCompletingIds((prev) => new Set(prev).add(item.id));

    if (!rowAnims.current.has(item.id)) {
      rowAnims.current.set(item.id, new Animated.Value(1));
    }
    const anim = rowAnims.current.get(item.id)!;

    Animated.sequence([
      Animated.delay(280),
      Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => {
      item.onComplete?.();
    });
  }, []);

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
        const completing = completingIds.has(item.id);
        const rowAnim = rowAnims.current.get(item.id);
        return (
          <Animated.View
            key={item.id}
            style={completing && rowAnim ? { opacity: rowAnim } : undefined}
          >
            <Card padding={0}>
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
                  <Pressable
                    onPress={item.onSkip}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Skip ${item.title}`}
                    style={[styles.skipBtn, { borderColor: theme.colors.border }]}
                  >
                    <Ionicons
                      name="play-skip-forward-outline"
                      size={14}
                      color={theme.colors.textMuted}
                    />
                  </Pressable>
                )}
                {item.onComplete && (
                  <Checkbox
                    checked={completing}
                    onToggle={() => handleComplete(item)}
                    size={28}
                    color={item.color}
                  />
                )}
              </View>
              {i < items.length - 1 && (
                <View style={[styles.divider, { backgroundColor: theme.colors.borderSoft }]} />
              )}
            </Card>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 16,
  },
  rowContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1, gap: 2 },
  skipBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
});
