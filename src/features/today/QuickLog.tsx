import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { Input } from '@/components/Input';
import { ScaleSelector } from '@/components/ScaleSelector';
import { Text } from '@/components/Text';
import { MOOD_SCALE } from '@/constants/options';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { type MorningInput, selectTodayMorning, useMorningStore } from '@/store/morningStore';
import { selectTodayCheckIn, useWellnessStore, type WellnessInput } from '@/store/wellnessStore';
import { haptic } from '@/utils';

interface QuickLogProps {
  onFullCheckIn: () => void;
  onMorning: () => void;
  onReflect: () => void;
}

/**
 * The ≤90-second daily loop. One tap logs your mood; everything else is
 * optional and inline (energy, one gratitude, one intention) — no heavyweight
 * flow required. Writes straight into the wellness + morning stores, so the
 * "go deeper" screens stay in sync. This is the retention centrepiece: the
 * essential ritual should never feel like homework.
 */
export function QuickLog({ onFullCheckIn, onMorning, onReflect }: QuickLogProps) {
  const theme = useTheme();
  const checkIn = useWellnessStore(selectTodayCheckIn);
  const saveWellness = useWellnessStore((s) => s.saveToday);
  const morning = useMorningStore(selectTodayMorning);
  const saveMorning = useMorningStore((s) => s.saveToday);

  const [gratitude, setGratitude] = useState(() => morning?.gratitudeList?.[0] ?? '');
  const [intention, setIntention] = useState(() => morning?.dailyIntention ?? '');

  const moodFace = checkIn ? Math.ceil(checkIn.mood / 2) : null; // 1–10 → 1–5
  const energyLevel = checkIn ? Math.ceil(checkIn.energy / 2) : 3;

  function wellness(overrides: Partial<WellnessInput>): WellnessInput {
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

  function morningInput(overrides: Partial<MorningInput>): MorningInput {
    return {
      gratitudeList: morning?.gratitudeList ?? [],
      affirmationsUsed: morning?.affirmationsUsed ?? [],
      customAffirmations: morning?.customAffirmations ?? [],
      dailyIntention: morning?.dailyIntention ?? '',
      ...overrides,
    };
  }

  function pickMood(face: number) {
    haptic.success();
    void saveWellness(wellness({ mood: face * 2 })); // 1–5 face → 2,4,6,8,10
  }

  function pickEnergy(level: number) {
    void saveWellness(wellness({ energy: level * 2 }));
  }

  function commitGratitude() {
    const list = [...(morning?.gratitudeList ?? [])];
    list[0] = gratitude.trim();
    void saveMorning(morningInput({ gratitudeList: list }));
  }

  function commitIntention() {
    void saveMorning(morningInput({ dailyIntention: intention.trim() }));
  }

  const logged = !!checkIn;

  return (
    <Card padding={18} style={styles.wrap}>
      <View style={styles.header}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {logged ? 'Today, logged' : 'Take a minute for today'}
        </Text>
        {logged && (
          <View style={[styles.badge, { backgroundColor: theme.colors.successSoft }]}>
            <Ionicons name="checkmark" size={13} color={theme.colors.success} />
          </View>
        )}
      </View>

      {/* Mood — the one near-required tap */}
      <Text variant="caption" color="textMuted" style={styles.label}>
        How are you feeling?
      </Text>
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

      {/* Energy — one tap, optional */}
      <View style={styles.energyRow}>
        <Text variant="caption" color="textMuted" style={{ width: 56 }}>
          Energy
        </Text>
        <View style={{ flex: 1 }}>
          <ScaleSelector value={energyLevel} onChange={pickEnergy} min={1} max={5} />
        </View>
      </View>

      <Divider spacing={14} />

      {/* Gratitude + intention — one line each, optional */}
      <Input
        icon="leaf-outline"
        placeholder="One thing you’re grateful for"
        value={gratitude}
        onChangeText={setGratitude}
        onBlur={commitGratitude}
        onSubmitEditing={commitGratitude}
        returnKeyType="done"
        containerStyle={styles.field}
      />
      <Input
        icon="compass-outline"
        placeholder="Today, I want to be…"
        value={intention}
        onChangeText={setIntention}
        onBlur={commitIntention}
        onSubmitEditing={commitIntention}
        returnKeyType="done"
        containerStyle={styles.field}
      />

      {/* Go deeper */}
      <View style={styles.deeper}>
        <DeepLink label="Full check-in" onPress={onFullCheckIn} />
        <DeepLink label="Morning mindset" onPress={onMorning} />
        <DeepLink label="Reflect" onPress={onReflect} />
      </View>
    </Card>
  );
}

function DeepLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6}>
      <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.xs },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing['md+'] },
  badge: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { marginBottom: spacing['sm+'] },
  moods: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  mood: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing['sm+'],
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emoji: { fontSize: 24 },
  energyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg },
  field: { marginTop: spacing.md },
  deeper: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xl },
});
