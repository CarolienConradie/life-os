import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { EMOTIONS, QUICK_MOODS } from '@/constants/wellness';
import { useTheme } from '@/hooks/useTheme';
import { type MoodCheckInInput, useMoodCheckInStore } from '@/store/moodCheckInStore';
import type { Emotion } from '@/types';
import { haptic } from '@/utils';

const LEVELS = [1, 2, 3, 4, 5];

/**
 * Mood check-in — a single calm screen. Pick an overall mood, tag any emotions
 * with an intensity (for trend analytics), and optionally jot the reason. No
 * "what will you do about it" step; longer thoughts belong in the journal.
 */
export function QuickMoodScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const addCheckIn = useMoodCheckInStore((s) => s.add);

  // The *card* that was picked, not just its 1-5 value: two cards can share a
  // value (Tired and Anxious are both a 2), so the number alone can neither
  // identify the selection nor describe it afterwards.
  const [picked, setPicked] = useState<(typeof QUICK_MOODS)[number] | null>(null);
  const mood = picked?.mood ?? null;
  const [levels, setLevels] = useState<Partial<Record<Emotion, number>>>({});
  const [reason, setReason] = useState('');

  const toggleEmotion = (id: Emotion) => {
    haptic.select();
    setLevels((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = 3;
      return next;
    });
  };

  const setLevel = (id: Emotion, level: number) => {
    haptic.select();
    setLevels((prev) => ({ ...prev, [id]: level }));
  };

  async function save() {
    if (!picked) return;
    // Record the chosen card as an emotion so the log remembers *what* was felt,
    // not just how low or high it scored. Without this a quick "Tired" tap was
    // stored as a bare 2 and read back as "Feeling low". An explicit intensity
    // the user set for that emotion wins over the implied one.
    const withPicked: Partial<Record<Emotion, number>> = {
      [picked.emotion]: 3,
      ...levels,
    };
    const emotions = Object.keys(withPicked) as Emotion[];
    const input: MoodCheckInInput = {
      mood: picked.mood,
      emotions,
      emotionLevels: withPicked,
      energy: 5,
      stress: 5,
      note: reason.trim() || undefined,
    };
    await addCheckIn(input);
    haptic.success();
    navigation.goBack();
  }

  return (
    <View style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topBar}>
        <IconButton icon="close" onPress={() => navigation.goBack()} accessibilityLabel="Close" />
        <Text variant="bodyStrong">How are you feeling?</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Overall mood */}
        <View style={styles.moodRow}>
          {QUICK_MOODS.map((m) => {
            const active = picked?.emotion === m.emotion;
            return (
              <Pressable
                key={m.label}
                onPress={() => {
                  haptic.success();
                  setPicked(m);
                }}
                accessibilityRole="button"
                accessibilityLabel={m.label}
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.moodCard,
                  {
                    backgroundColor: active ? m.color + '22' : theme.colors.surface,
                    borderColor: active ? m.color : theme.colors.border,
                  },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Text style={styles.moodGlyph}>{m.glyph}</Text>
                <Text variant="caption" style={{ color: theme.colors.textSecondary }}>
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Emotions with intensity */}
        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          Emotions · optional
        </Text>
        <Text variant="caption" color="textFaint" style={styles.hint}>
          Tap what fits, then set how strong it feels.
        </Text>
        <View style={styles.emotionList}>
          {EMOTIONS.map((e) => {
            const level = levels[e.id];
            const selected = level !== undefined;
            return (
              <View key={e.id} style={styles.emotionRow}>
                <Pressable
                  onPress={() => toggleEmotion(e.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={e.label}
                  style={[
                    styles.emotionChip,
                    {
                      backgroundColor: selected ? theme.colors.accentSoft : theme.colors.surface,
                      borderColor: selected ? theme.colors.accent : theme.colors.border,
                    },
                  ]}
                >
                  <Text
                    variant="body"
                    style={{
                      color: selected ? theme.colors.accentDeep : theme.colors.textSecondary,
                    }}
                  >
                    {e.label}
                  </Text>
                </Pressable>
                {selected && (
                  <View style={styles.levels}>
                    {LEVELS.map((n) => (
                      <Pressable
                        key={n}
                        onPress={() => setLevel(e.id, n)}
                        hitSlop={4}
                        accessibilityRole="button"
                        accessibilityLabel={`${e.label} intensity ${n}`}
                        style={[
                          styles.levelDot,
                          {
                            backgroundColor:
                              n <= (level ?? 0) ? theme.colors.accent : theme.colors.backgroundDim,
                          },
                        ]}
                      />
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </View>

        {/* Reason */}
        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          What's behind it? · optional
        </Text>
        <Input
          value={reason}
          onChangeText={setReason}
          placeholder="A line on why — for your trends."
          multiline
          style={styles.reason}
        />

        <Button
          label="Save check-in"
          icon="checkmark"
          onPress={save}
          disabled={!mood}
          style={styles.save}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing['5xl'] },
  moodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center' },
  moodCard: {
    alignItems: 'center',
    gap: spacing['xs+'],
    paddingVertical: spacing['md+'],
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    minWidth: 88,
  },
  moodGlyph: { fontSize: 30, lineHeight: 36 },
  sectionLabel: { marginTop: spacing['3xl'], marginBottom: spacing.xs },
  hint: { marginBottom: spacing.md },
  emotionList: { gap: spacing.sm },
  emotionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  emotionChip: {
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 120,
  },
  levels: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  levelDot: { width: 18, height: 18, borderRadius: radius.full },
  reason: { minHeight: 80, marginTop: spacing.xs },
  save: { marginTop: spacing['3xl'] },
});
