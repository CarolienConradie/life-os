import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { Divider } from '@/components/Divider';
import { useTheme } from '@/hooks/useTheme';
import { useMorningStore, selectTodayMorning } from '@/store/morningStore';
import { useAuthStore } from '@/store/authStore';
import { useValuesStore, selectOrderedValues } from '@/store/valuesStore';
import { affirmationOfTheDay } from '@/constants/mindset';
import { valueAffirmation } from '@/constants/values';
import { todayISO, getTimeOfDay } from '@/utils';

interface MorningRitualCardProps {
  onOpen: () => void;
}

export function MorningRitualCard({ onOpen }: MorningRitualCardProps) {
  const theme = useTheme();
  const entry = useMorningStore(selectTodayMorning);
  const profile = useAuthStore((s) => s.profile);
  const orderedValues = useValuesStore(selectOrderedValues);

  const affirmation = affirmationOfTheDay(
    todayISO(),
    profile?.customAffirmations ?? [],
    profile?.favoriteAffirmations ?? [],
    orderedValues.map((v) => valueAffirmation(v.name))
  );

  const isMorning = getTimeOfDay() === 'morning';

  if (entry) {
    return <DoneState entry={entry} affirmation={affirmation} />;
  }

  return (
    <Card onPress={onOpen} padding={18} style={!isMorning ? { opacity: 0.85 } : undefined}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="partly-sunny-outline" size={18} color={theme.colors.accentDeep} />
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Start your morning
        </Text>
        <View style={[styles.badge, { backgroundColor: theme.colors.accentSoft }]}>
          <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
            Begin
          </Text>
        </View>
      </View>

      <Text variant="serif" color="text" style={styles.affirmation}>
        "{affirmation}"
      </Text>

      <View style={styles.hintRow}>
        <Ionicons name="leaf-outline" size={13} color={theme.colors.textFaint} />
        <Text variant="caption" color="textFaint">
          Gratitude · Affirmation · Intention
        </Text>
      </View>
    </Card>
  );
}

function DoneState({
  entry,
  affirmation,
}: {
  entry: NonNullable<ReturnType<typeof selectTodayMorning>>;
  affirmation: string;
}) {
  const theme = useTheme();
  const gratitudes = entry.gratitudeList.filter((g) => g.trim());
  const displayAffirmation = entry.affirmationsUsed[0] ?? affirmation;

  return (
    <Card padding={18}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="partly-sunny-outline" size={18} color={theme.colors.accentDeep} />
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          This morning
        </Text>
        <View style={[styles.badge, { backgroundColor: theme.colors.successSoft }]}>
          <Ionicons name="checkmark" size={13} color={theme.colors.success} />
          <Text variant="caption" style={{ color: theme.colors.success, fontWeight: '600' }}>
            Done
          </Text>
        </View>
      </View>

      {gratitudes.length > 0 && (
        <View style={styles.block}>
          <Text variant="caption" color="textMuted">
            Grateful for
          </Text>
          {gratitudes.map((g, i) => (
            <View key={i} style={styles.gratitudeItem}>
              <Ionicons name="leaf-outline" size={13} color={theme.colors.accent} />
              <Text variant="body" style={{ flex: 1 }}>
                {g}
              </Text>
            </View>
          ))}
        </View>
      )}

      <Divider />

      <Text variant="serif" color="text" style={styles.doneAffirmation}>
        "{displayAffirmation}"
      </Text>

      {entry.dailyIntention.trim().length > 0 && (
        <>
          <Divider />
          <View style={styles.intentionRow}>
            <Ionicons name="compass-outline" size={15} color={theme.colors.accentDeep} />
            <Text variant="bodyStrong" color="accentDeep" style={{ flex: 1 }}>
              {entry.dailyIntention}
            </Text>
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  affirmation: { lineHeight: 28, marginBottom: 12 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  block: { paddingVertical: 10, gap: 6 },
  gratitudeItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  doneAffirmation: { lineHeight: 26, paddingVertical: 10 },
  intentionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10 },
});
