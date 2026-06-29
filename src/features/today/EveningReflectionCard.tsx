import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { useReflectionStore, selectTodayReflection } from '@/store/reflectionStore';
import { useMorningStore, selectTodayMorning } from '@/store/morningStore';
import { INTENTION_LIVED_OPTIONS } from '@/constants/mindset';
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
    const livedOption = reflection.intentionLived
      ? INTENTION_LIVED_OPTIONS.find((o) => o.id === reflection.intentionLived)
      : null;

    return (
      <Card padding={18}>
        <View style={styles.header}>
          <View style={[styles.icon, { backgroundColor: theme.colors.warningSoft ?? theme.colors.accentSoft }]}>
            <Ionicons name="moon-outline" size={18} color={theme.colors.warning ?? theme.colors.accentDeep} />
          </View>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            Day complete
          </Text>
          <View style={[styles.badge, { backgroundColor: theme.colors.successSoft }]}>
            <Ionicons name="checkmark" size={13} color={theme.colors.success} />
            <Text variant="caption" style={{ color: theme.colors.success, fontWeight: '600' }}>
              Done
            </Text>
          </View>
        </View>

        {livedOption && (
          <View style={styles.livedRow}>
            <Ionicons
              name={livedOption.icon as keyof typeof Ionicons.glyphMap}
              size={15}
              color={theme.colors.textMuted}
            />
            <Text variant="caption" color="textMuted">
              Intention: {livedOption.label.toLowerCase()}
            </Text>
          </View>
        )}

        {reflection.wentWell?.trim() ? (
          <View style={styles.previewRow}>
            <Ionicons name="sunny-outline" size={13} color={theme.colors.accent} />
            <Text variant="body" color="textSecondary" numberOfLines={2} style={{ flex: 1 }}>
              {reflection.wentWell}
            </Text>
          </View>
        ) : null}
      </Card>
    );
  }

  const intention = morning?.dailyIntention?.trim();

  return (
    <Card onPress={onOpen} padding={18}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.warningSoft ?? theme.colors.accentSoft }]}>
          <Ionicons name="moon-outline" size={18} color={theme.colors.warning ?? theme.colors.accentDeep} />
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
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  intentionContext: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  livedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  previewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
});
