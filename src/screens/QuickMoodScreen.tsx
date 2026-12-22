import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { ScaleSelector } from '@/components/ScaleSelector';
import { Text } from '@/components/Text';
import { EMOTIONS, MOOD_SCALE_MAX, QUICK_MOODS } from '@/constants/mood';
import { radius, spacing } from '@/constants/theme';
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
  // Mood, energy and stress are asked here on the same 1–10 scales as the
  // morning and evening rituals, so the three points of the day are one series
  // rather than three that merely sound alike. Null until answered — the card
  // above names the feeling, it does not score it.
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [stress, setStress] = useState<number | null>(null);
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
    if (mood == null) return;
    // Record the chosen card as an emotion so the log remembers *what* was felt,
    // not just how low or high it scored. Without this a quick "Tired" tap was
    // stored as a bare 2 and read back as "Feeling low". An explicit intensity
    // the user set for that emotion wins over the implied one.
    const withPicked: Partial<Record<Emotion, number>> = {
      ...(picked ? { [picked.emotion]: 3 } : {}),
      ...levels,
    };
    const emotions = Object.keys(withPicked) as Emotion[];
    const input: MoodCheckInInput = {
      mood,
      emotions,
      emotionLevels: withPicked,
      // Whatever was actually answered. These used to be saved as a literal 5,
      // which stored a fabricated mid-scale reading on every single check-in.
      energy,
      stress,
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
        {/* The same three questions the rituals ask, on the same 1–10 scales. */}
        <View style={styles.scales}>
          <ScaleRow
            label="How do I feel right now?"
            value={mood}
            onChange={setMood}
            color={theme.colors.accent}
          />
          <ScaleRow
            label="How much energy do I have right now?"
            value={energy}
            onChange={setEnergy}
            color={theme.colors.accent}
          />
          <ScaleRow
            label="How stressed do I feel right now?"
            value={stress}
            onChange={setStress}
            color={theme.colors.warning}
          />
        </View>

        {/* What the feeling is — the card names it, it does not score it. */}
        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          What is it? · optional
        </Text>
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
                aria-pressed={active}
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
        <Text variant="caption" color="textMuted" style={styles.hint}>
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
                  aria-pressed={selected}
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
          accessibilityLabel="What's behind it"
          value={reason}
          onChangeText={setReason}
          placeholder="A line on why, for your trends."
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

/** One 1–10 question. Nothing pre-selected; an untouched scale stays null so
 *  "not answered" and "answered 5" can never become the same number. */
function ScaleRow({
  label,
  value,
  onChange,
  color,
}: {
  label: string;
  value: number | null;
  onChange: (n: number) => void;
  color: string;
}) {
  return (
    <View style={styles.scaleRow}>
      <View style={styles.scaleFoot}>
        <Text variant="body">{label}</Text>
        <Text variant="body" style={{ color }}>
          {value ?? '–'}
        </Text>
      </View>
      <ScaleSelector
        value={value ?? 0}
        onChange={onChange}
        min={1}
        max={MOOD_SCALE_MAX}
        color={color}
        label={label}
      />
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
  scales: { gap: spacing.md, marginBottom: spacing.lg },
  scaleRow: { gap: 6 },
  scaleFoot: { flexDirection: 'row', justifyContent: 'space-between' },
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
