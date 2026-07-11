import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import { selectTodayMoodCheckIns, useMoodCheckInStore } from '@/store/moodCheckInStore';

/**
 * One-tap mood log at eye level. Once the user has logged any mood today, the
 * row collapses to a subtle chip showing the most recent value — inviting a
 * fresh log with a tap without demanding it. Everything richer (emotions,
 * energy, stress, note) still lives on the full QuickMood screen.
 */
const FACES: { mood: number; glyph: string; label: string }[] = [
  { mood: 1, glyph: '😞', label: 'Rough' },
  { mood: 2, glyph: '🙁', label: 'Low' },
  { mood: 3, glyph: '😐', label: 'Okay' },
  { mood: 4, glyph: '🙂', label: 'Good' },
  { mood: 5, glyph: '😄', label: 'Great' },
];

interface InlineMoodRowProps {
  /** Deep-link to the full mood picker for emotions + energy + stress. */
  onOpenFull?: () => void;
}

export function InlineMoodRow({ onOpenFull }: InlineMoodRowProps) {
  const theme = useTheme();
  const today = useMoodCheckInStore(selectTodayMoodCheckIns);
  const addMood = useMoodCheckInStore((s) => s.add);
  const { fire } = useCompletionFeedback();
  const [justLogged, setJustLogged] = useState<number | null>(null);

  const latest = today[0];

  const handleQuickLog = (mood: number) => {
    setJustLogged(mood);
    // Reasonable defaults; user can log a richer check-in from the full screen.
    void addMood({ mood, emotions: [], energy: 5, stress: 5 });
    // No dedicated mood event yet; reuse the "small daily log" success feel.
    fire('habitLogged');
  };

  if (latest && justLogged === null) {
    const face = FACES.find((f) => f.mood === Math.round(latest.mood)) ?? FACES[2];
    return (
      <Pressable
        onPress={onOpenFull}
        accessibilityRole="button"
        accessibilityLabel={`Mood logged today: ${face!.label}. Tap to log again.`}
        style={({ pressed }) => [
          styles.chip,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
          },
          pressed && { opacity: 0.8 },
        ]}
      >
        <Text style={styles.faceGlyph}>{face!.glyph}</Text>
        <Text variant="caption" color="textMuted" style={styles.chipText}>
          Feeling {face!.label.toLowerCase()} · tap to check in again
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.row}>
      <Text variant="caption" color="textMuted" style={styles.prompt}>
        How are you?
      </Text>
      <View style={styles.faces}>
        {FACES.map((f) => {
          const picked = justLogged === f.mood;
          return (
            <Pressable
              key={f.mood}
              onPress={() => handleQuickLog(f.mood)}
              hitSlop={4}
              testID={`mood-face-${f.mood}`}
              accessibilityRole="button"
              accessibilityLabel={`Log mood as ${f.label}`}
              style={({ pressed }) => [
                styles.face,
                {
                  backgroundColor: picked ? theme.colors.accentSoft : theme.colors.surface,
                  borderColor: picked ? theme.colors.accent : theme.colors.border,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={styles.faceGlyph}>{f.glyph}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
    paddingHorizontal: 2,
  },
  prompt: {
    flexShrink: 1,
  },
  faces: {
    flexDirection: 'row',
    gap: 4,
  },
  face: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceGlyph: {
    fontSize: 18,
    lineHeight: 22,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.md,
    alignSelf: 'flex-start',
  },
  chipText: {
    flexShrink: 1,
  },
});
