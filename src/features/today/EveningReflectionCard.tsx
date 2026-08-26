import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectTodayReflection, useReflectionStore } from '@/store/reflectionStore';
import { getTimeOfDay } from '@/utils';

interface EveningReflectionCardProps {
  onOpen: () => void;
}

export function EveningReflectionCard({ onOpen }: EveningReflectionCardProps) {
  const theme = useTheme();
  const reflection = useReflectionStore(selectTodayReflection);
  const morning = useMorningStore(selectTodayMorning);
  const timeSlot = getTimeOfDay();

  // Hide before evening unless already completed
  const isEvening = timeSlot === 'evening' || timeSlot === 'night';
  if (!isEvening && !reflection) return null;

  if (reflection) {
    return null;
  }

  const intention = morning?.dailyIntention?.trim();

  return (
    <Card onPress={onOpen} padding={18}>
      <View style={styles.header}>
        <View
          style={[
            styles.icon,
            { backgroundColor: theme.colors.warningSoft ?? theme.colors.accentSoft },
          ]}
        >
          <Ionicons
            name="moon-outline"
            size={18}
            color={theme.colors.warning ?? theme.colors.accentDeep}
          />
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Close your day
        </Text>
        <View style={[styles.badge, { backgroundColor: theme.colors.accentSoft }]}>
          <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
            Reflect
          </Text>
        </View>
      </View>

      {intention ? (
        <View style={styles.intentionContext}>
          <Ionicons name="compass-outline" size={13} color={theme.colors.textFaint} />
          <Text variant="caption" color="textMuted" numberOfLines={1} style={{ flex: 1 }}>
            Your intention: {intention}
          </Text>
        </View>
      ) : (
        <Text variant="caption" color="textFaint">
          Take a moment to reflect on today.
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing['sm+'],
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  intentionContext: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  livedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    marginBottom: spacing.sm,
  },
  previewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
});
