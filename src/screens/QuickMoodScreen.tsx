import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { MoodSelector } from '@/components/MoodSelector';
import { ScaleSelector } from '@/components/ScaleSelector';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { type MoodCheckInInput, useMoodCheckInStore } from '@/store/moodCheckInStore';
import type { Emotion } from '@/types';
import { haptic } from '@/utils';

const EMOTIONS: { id: Emotion; label: string; icon: string }[] = [
  { id: 'happy', label: 'Happy', icon: 'happy-outline' },
  { id: 'calm', label: 'Calm', icon: 'leaf-outline' },
  { id: 'grateful', label: 'Grateful', icon: 'heart-outline' },
  { id: 'hopeful', label: 'Hopeful', icon: 'sunny-outline' },
  { id: 'energised', label: 'Energised', icon: 'flash-outline' },
  { id: 'focused', label: 'Focused', icon: 'eye-outline' },
  { id: 'anxious', label: 'Anxious', icon: 'pulse-outline' },
  { id: 'frustrated', label: 'Frustrated', icon: 'thunderstorm-outline' },
  { id: 'sad', label: 'Sad', icon: 'rainy-outline' },
  { id: 'tired', label: 'Tired', icon: 'moon-outline' },
  { id: 'overwhelmed', label: 'Overwhelmed', icon: 'cloud-outline' },
  { id: 'restless', label: 'Restless', icon: 'swap-horizontal-outline' },
];

export function QuickMoodScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const addCheckIn = useMoodCheckInStore((s) => s.add);

  const [mood, setMood] = useState<number | null>(null);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [energy, setEnergy] = useState(5);
  const [stress, setStress] = useState(3);
  const [note, setNote] = useState('');

  function toggleEmotion(e: Emotion) {
    haptic.select();
    setEmotions((prev) => (prev.includes(e) ? prev.filter((x) => x !== e) : [...prev, e]));
  }

  async function save() {
    if (!mood) return;
    const input: MoodCheckInInput = { mood, emotions, energy, stress, note: note || undefined };
    await addCheckIn(input);
    haptic.success();
    navigation.goBack();
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={24} color={theme.colors.text} />
        </Pressable>
        <Text variant="subheading" style={{ flex: 1, textAlign: 'center' }}>
          How are you feeling?
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card padding={20}>
          <Text variant="bodyStrong" style={styles.label}>
            Mood
          </Text>
          <MoodSelector value={mood} onChange={setMood} />
        </Card>

        <Card padding={20}>
          <Text variant="bodyStrong" style={styles.label}>
            What are you feeling?
          </Text>
          <View style={styles.emotionGrid}>
            {EMOTIONS.map((e) => {
              const active = emotions.includes(e.id);
              return (
                <Pressable
                  key={e.id}
                  onPress={() => toggleEmotion(e.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.emotionChip,
                    {
                      backgroundColor: active ? theme.colors.accentSoft : theme.colors.surfaceMuted,
                      borderColor: active ? theme.colors.accent : theme.colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={e.icon as keyof typeof Ionicons.glyphMap}
                    size={16}
                    color={active ? theme.colors.accentDeep : theme.colors.textMuted}
                  />
                  <Text
                    variant="caption"
                    color={active ? 'accentDeep' : 'textSecondary'}
                    style={{ fontWeight: active ? '600' : '400' }}
                  >
                    {e.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card padding={20}>
          <View style={styles.scaleRow}>
            <Text variant="body" style={{ width: 60 }}>
              Energy
            </Text>
            <View style={{ flex: 1 }}>
              <ScaleSelector value={energy} onChange={setEnergy} min={1} max={10} label="Energy" />
            </View>
          </View>
          <View style={[styles.scaleRow, { marginTop: 16 }]}>
            <Text variant="body" style={{ width: 60 }}>
              Stress
            </Text>
            <View style={{ flex: 1 }}>
              <ScaleSelector
                value={stress}
                onChange={setStress}
                min={1}
                max={10}
                color={theme.colors.warning}
                label="Stress"
              />
            </View>
          </View>
        </Card>

        <Card padding={20}>
          <Text variant="bodyStrong" style={styles.label}>
            Notes
          </Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Anything on your mind..."
            placeholderTextColor={theme.colors.textFaint}
            multiline
            style={[
              styles.noteInput,
              {
                color: theme.colors.text,
                backgroundColor: theme.colors.backgroundDim,
                borderColor: theme.colors.border,
              },
            ]}
          />
        </Card>

        <Button label="Save check-in" onPress={save} disabled={!mood} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 12,
    gap: 8,
  },
  content: { gap: 16, paddingBottom: 40 },
  label: { marginBottom: 12 },
  emotionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  emotionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  scaleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  noteInput: {
    minHeight: 80,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 15,
    textAlignVertical: 'top',
  },
});
