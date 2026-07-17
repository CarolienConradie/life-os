import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { type MoodCheckInInput, useMoodCheckInStore } from '@/store/moodCheckInStore';
import { haptic } from '@/utils';

const QUICK_MOODS = [
  { mood: 5, glyph: '😊', label: 'Happy', color: '#7E9B8A' },
  { mood: 2, glyph: '😴', label: 'Tired', color: '#8A857B' },
  { mood: 1, glyph: '😡', label: 'Frustrated', color: '#C26B5A' },
  { mood: 2, glyph: '😰', label: 'Anxious', color: '#C29A3B' },
  { mood: 4, glyph: '😌', label: 'Calm', color: '#6B86A8' },
];

const CAUSES = [
  'Work', 'Gym', 'Family', 'Relationship', 'Friends',
  'Money', 'Health', 'Sleep', 'Productivity', 'Other',
];

const ACTIONS = [
  'Take a walk', 'Drink water', 'Deep breath', 'Stretch',
  'Continue working', 'Message someone', 'Journal',
];

export function QuickMoodScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const addCheckIn = useMoodCheckInStore((s) => s.add);

  const [step, setStep] = useState<'mood' | 'cause' | 'action'>('mood');
  const [selectedMood, setSelectedMood] = useState<number | null>(null);
  const [cause, setCause] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function pickMood(mood: number) {
    haptic.success();
    setSelectedMood(mood);
    setStep('cause');
  }

  async function pickCause(c: string | null) {
    haptic.select();
    setCause(c);
    setStep('action');
  }

  async function pickAction(a: string | null) {
    haptic.select();
    setAction(a);
    await save(a);
  }

  async function skipAndSave() {
    await save(null);
  }

  async function save(chosenAction: string | null) {
    if (!selectedMood) return;
    setSaving(true);
    const input: MoodCheckInInput = {
      mood: selectedMood,
      emotions: [],
      energy: 5,
      stress: 5,
      cause: cause ?? undefined,
      action: chosenAction ?? undefined,
    };
    await addCheckIn(input);
    haptic.success();
    navigation.goBack();
  }

  return (
    <View style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <View style={styles.topBar}>
        <IconButton icon="close" onPress={() => navigation.goBack()} />
        <View style={styles.dots}>
          {['mood', 'cause', 'action'].map((s, i) => (
            <View
              key={s}
              style={[
                styles.dot,
                {
                  backgroundColor:
                    (s === 'mood' && selectedMood) ||
                    (s === 'cause' && cause !== null) ||
                    (s === 'action' && action !== null)
                      ? theme.colors.accent
                      : step === s
                        ? theme.colors.text
                        : theme.colors.border,
                  width: step === s ? 22 : 7,
                },
              ]}
            />
          ))}
        </View>
        {step !== 'mood' && (
          <Pressable onPress={skipAndSave} hitSlop={8} style={styles.skip}>
            <Text variant="bodyStrong" color="textMuted">
              Done
            </Text>
          </Pressable>
        )}
        {step === 'mood' && <View style={{ width: 36 }} />}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {step === 'mood' && (
          <>
            <Text variant="title" style={styles.prompt}>
              How are you?
            </Text>
            <Text variant="body" color="textMuted" style={styles.hint}>
              One tap — no overthinking.
            </Text>
            <View style={styles.moodGrid}>
              {QUICK_MOODS.map((m) => (
                <Pressable
                  key={m.label}
                  onPress={() => pickMood(m.mood)}
                  accessibilityRole="button"
                  accessibilityLabel={m.label}
                  style={({ pressed }) => [
                    styles.moodCard,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                    },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Text style={styles.moodGlyph}>{m.glyph}</Text>
                  <Text
                    variant="bodyStrong"
                    style={{ color: theme.colors.text, fontSize: 14 }}
                  >
                    {m.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {step === 'cause' && (
          <>
            <Text variant="title" style={styles.prompt}>
              What caused this?
            </Text>
            <Text variant="body" color="textMuted" style={styles.hint}>
              Optional — tap one, or skip to save.
            </Text>
            <View style={styles.chipGrid}>
              {CAUSES.map((c) => (
                <Chip
                  key={c}
                  label={c}
                  selected={cause === c}
                  onPress={() => pickCause(cause === c ? null : c)}
                />
              ))}
            </View>
          </>
        )}

        {step === 'action' && (
          <>
            <Text variant="title" style={styles.prompt}>
              What will you do?
            </Text>
            <Text variant="body" color="textMuted" style={styles.hint}>
              A tiny step forward — optional.
            </Text>
            <View style={styles.chipGrid}>
              {ACTIONS.map((a) => (
                <Chip
                  key={a}
                  label={a}
                  selected={action === a}
                  onPress={() => pickAction(action === a ? null : a)}
                />
              ))}
            </View>
          </>
        )}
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
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 7, borderRadius: 4 },
  skip: { paddingHorizontal: 8 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 40,
  },
  prompt: { marginBottom: 8 },
  hint: { marginBottom: 28 },
  moodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
  },
  moodCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 20,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    width: '30%',
    minWidth: 100,
  },
  moodGlyph: { fontSize: 36, lineHeight: 42 },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
