import Ionicons from '@expo/vector-icons/Ionicons';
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

/**
 * The evening's optional half: a quiet way into the written reflection.
 *
 * The mirror of `MorningArtifacts`'s invitation, and it obeys the same rule —
 * it invites, it never nags. No skip control, no colour that reads as a
 * warning, and it disappears the moment something is written rather than
 * turning into a tick to collect. Evening-only, because a prompt to reflect on
 * a day still being lived is a prompt to make something up.
 */
export function EveningReflectionCard({ onOpen }: EveningReflectionCardProps) {
  const theme = useTheme();
  const reflection = useReflectionStore(selectTodayReflection);
  const morning = useMorningStore(selectTodayMorning);
  const timeSlot = getTimeOfDay();

  const isEvening = timeSlot === 'evening' || timeSlot === 'night';
  if (!isEvening || reflection) return null;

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
          Reflect on today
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
          Optional, and open all evening.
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
