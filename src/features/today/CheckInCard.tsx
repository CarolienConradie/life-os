import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { ScaleSelector } from '@/components/ScaleSelector';
import { useTheme } from '@/hooks/useTheme';
import { useWellnessStore, selectTodayCheckIn, type WellnessInput } from '@/store/wellnessStore';
import { MOOD_SCALE } from '@/constants/options';
import { haptic } from '@/utils';

interface CheckInCardProps {
  onFullCheckIn: () => void;
}

export function CheckInCard({ onFullCheckIn }: CheckInCardProps) {
  const theme = useTheme();
  const checkIn = useWellnessStore(selectTodayCheckIn);
  const saveWellness = useWellnessStore((s) => s.saveToday);

  const moodFace = checkIn ? Math.ceil(checkIn.mood / 2) : null;
  const energyLevel = checkIn ? Math.ceil(checkIn.energy / 2) : 3;

  function defaults(overrides: Partial<WellnessInput>): WellnessInput {
    return {
      mood: checkIn?.mood ?? 6,
      energy: checkIn?.energy ?? 6,
      focus: checkIn?.focus ?? 6,
      stress: checkIn?.stress ?? 4,
      sleepQuality: checkIn?.sleepQuality ?? 6,
      note: checkIn?.note,
      ...overrides,
    };
  }

  function pickMood(face: number) {
    haptic.success();
    void saveWellness(defaults({ mood: face * 2 }));
  }

  function pickEnergy(level: number) {
    void saveWellness(defaults({ energy: level * 2 }));
  }

  const loggedTime = checkIn
    ? new Date(checkIn.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <Card padding={18}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="heart-circle-outline" size={18} color={theme.colors.accentDeep} />
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          How are you?
        </Text>
        {loggedTime && (
          <Text variant="caption" color="textFaint">
            Logged at {loggedTime}
          </Text>
        )}
      </View>

      <View style={styles.moods}>
        {MOOD_SCALE.map((m) => {
          const active = moodFace === m.value;
          return (
            <Pressable
              key={m.value}
              onPress={() => pickMood(m.value)}
              style={[
                styles.mood,
                {
                  backgroundColor: active ? theme.colors.accentSoft : 'transparent',
                  borderColor: active ? theme.colors.accent : theme.colors.border,
                },
              ]}
            >
              <Text style={styles.emoji}>{m.emoji}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.energyRow}>
        <Text variant="caption" color="textMuted" style={{ width: 56 }}>
          Energy
        </Text>
        <View style={{ flex: 1 }}>
          <ScaleSelector value={energyLevel} onChange={pickEnergy} min={1} max={5} />
        </View>
      </View>

      <Pressable onPress={onFullCheckIn} style={styles.deepLink} hitSlop={6}>
        <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
          Full check-in →
        </Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  moods: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  mood: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emoji: { fontSize: 24 },
  energyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  deepLink: { alignSelf: 'flex-end', marginTop: 14 },
});
