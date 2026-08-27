import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { faceFor, MOOD_SCALE_MAX } from '@/constants/mood';
import { radius, spacing } from '@/constants/theme';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import { selectTodayMoodCheckIns, useMoodCheckInStore } from '@/store/moodCheckInStore';
import { toISODate, yesterdayISO } from '@/utils';

/**
 * The dashboard mood chip.
 *
 * Shows today's mood (or an invitation to log one), how it compares with
 * yesterday, and an expandable one-tap logger. Everything richer — emotions,
 * energy, stress, cause, note — still lives on the full QuickMood screen.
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
  const allCheckIns = useMoodCheckInStore((s) => s.checkIns);
  const addMood = useMoodCheckInStore((s) => s.add);
  const { fire } = useCompletionFeedback();
  const [expanded, setExpanded] = useState(false);

  const latest = today[0];

  /**
   * Yesterday's average mood. Derived from the check-in's *local* calendar day
   * (`toISODate(new Date(timestamp))`) rather than the UTC prefix of the stored
   * timestamp — comparing a UTC string against a local date misfiles evening
   * check-ins (audit C2).
   */
  const yesterdayAvg = useMemo(() => {
    const y = yesterdayISO();
    const moods = allCheckIns
      .filter((c) => toISODate(new Date(c.timestamp)) === y)
      .map((c) => c.mood);
    if (moods.length === 0) return null;
    return moods.reduce((a, b) => a + b, 0) / moods.length;
  }, [allCheckIns]);

  const trend =
    latest && yesterdayAvg != null
      ? latest.mood > yesterdayAvg
        ? { icon: 'trending-up' as const, tone: theme.colors.success, text: 'up from yesterday' }
        : latest.mood < yesterdayAvg
          ? {
              icon: 'trending-down' as const,
              tone: theme.colors.warning,
              text: 'down from yesterday',
            }
          : { icon: 'remove' as const, tone: theme.colors.textMuted, text: 'same as yesterday' }
      : null;

  const handleQuickLog = (face: number) => {
    // The row shows five faces; mood is stored on the ritual's 1–10 scale, so
    // the face is a *shortcut into* that scale rather than a value of its own:
    // face 1 → 1, face 5 → 10, evenly spaced.
    const mood = Math.round(1 + ((face - 1) / (FACES.length - 1)) * (MOOD_SCALE_MAX - 1));
    // Energy and stress are deliberately absent, not 5. This row does not ask
    // them, and writing a mid-scale constant made every check-in look like a
    // reported reading of exactly 5.
    void addMood({ mood, emotions: [] });
    fire('habitLogged');
    setExpanded(false);
  };

  const showLogger = expanded || !latest;

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        {latest ? (
          <Pressable
            onPress={onOpenFull}
            accessibilityRole="button"
            accessibilityLabel={`Mood today: ${faceFor(latest.mood, latest.moodScale).label}. Open full check-in.`}
            style={({ pressed }) => [
              styles.chip,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
              pressed && { opacity: theme.interaction.pressedOpacity },
            ]}
          >
            <Text style={styles.faceGlyph}>{faceFor(latest.mood, latest.moodScale).glyph}</Text>
            <Text variant="caption" color="textSecondary">
              Feeling {faceFor(latest.mood, latest.moodScale).label.toLowerCase()}
            </Text>
            {trend && (
              <>
                <Ionicons name={trend.icon} size={13} color={trend.tone} />
                <Text variant="caption" style={{ color: trend.tone }}>
                  {trend.text}
                </Text>
              </>
            )}
          </Pressable>
        ) : (
          <Text variant="caption" color="textMuted" style={styles.prompt}>
            How are you?
          </Text>
        )}

        {latest && (
          <Pressable
            onPress={() => setExpanded((v) => !v)}
            hitSlop={theme.interaction.hitSlop}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Hide quick mood logger' : 'Log another mood'}
            style={styles.expandBtn}
          >
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={theme.colors.textMuted}
            />
          </Pressable>
        )}
      </View>

      {showLogger && (
        <View style={styles.faces}>
          {FACES.map((f) => (
            <Pressable
              key={f.mood}
              onPress={() => handleQuickLog(f.mood)}
              testID={`mood-face-${f.mood}`}
              accessibilityRole="button"
              accessibilityLabel={`Log mood as ${f.label}`}
              style={({ pressed }) => [
                styles.face,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                pressed && { opacity: theme.interaction.pressedOpacity },
              ]}
            >
              <Text style={styles.faceGlyph}>{f.glyph}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  prompt: { flexShrink: 1 },
  expandBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -spacing.md,
  },
  faces: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  face: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 1,
    minHeight: 44,
  },
  chipText: { flexShrink: 1 },
  faceGlyph: { fontSize: 18, lineHeight: 22 },
});
