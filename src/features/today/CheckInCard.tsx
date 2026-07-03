import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { useWellnessStore, selectTodayCheckIn } from '@/store/wellnessStore';
import { useMoodCheckInStore, selectTodayMoodCheckIns } from '@/store/moodCheckInStore';
import { MOOD_SCALE } from '@/constants/options';

interface CheckInCardProps {
  onFullCheckIn: () => void;
  /** Opens the QuickMood modal. */
  onQuickCheckIn?: () => void;
}

/**
 * Whole-card tap opens the quick mood modal (a focused, guided flow).
 * Small "Full wellness" affordance in the corner routes to the deeper form.
 * If the user has already checked in today, the card reflects it and prompts
 * a re-check with a friendly nudge instead of showing raw controls.
 */
export function CheckInCard({ onFullCheckIn, onQuickCheckIn }: CheckInCardProps) {
  const theme = useTheme();
  const checkIn = useWellnessStore(selectTodayCheckIn);
  const moodCheckIns = useMoodCheckInStore(selectTodayMoodCheckIns);

  const latestMood = checkIn
    ? Math.ceil(checkIn.mood / 2)
    : moodCheckIns[0]?.mood;
  const moodFace = latestMood ? MOOD_SCALE.find((m) => m.value === latestMood) : null;
  const totalCheckIns = moodCheckIns.length + (checkIn ? 1 : 0);

  const handlePress = onQuickCheckIn ?? onFullCheckIn;

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel="Open quick mood check-in"
      style={({ pressed }) => [
        pressed && { opacity: 0.85, transform: [{ scale: 0.997 }] },
      ]}
    >
      <Card padding={20}>
        <View style={styles.row}>
          <View
            style={[
              styles.emojiWrap,
              { backgroundColor: moodFace ? theme.colors.accentSoft : theme.colors.backgroundDim },
            ]}
          >
            {moodFace ? (
              <Text style={styles.emoji}>{moodFace.emoji}</Text>
            ) : (
              <Ionicons name="happy-outline" size={24} color={theme.colors.textSecondary} />
            )}
          </View>

          <View style={styles.textCol}>
            <Text variant="bodyStrong">How are you?</Text>
            <Text variant="caption" color="textMuted" numberOfLines={2}>
              {totalCheckIns === 0
                ? 'A quick check-in — mood, energy, stress, a few words.'
                : totalCheckIns === 1
                  ? "You've checked in once today. Tap for another."
                  : `${totalCheckIns} check-ins today — tap for another.`}
            </Text>
          </View>

          <Ionicons name="chevron-forward" size={18} color={theme.colors.textFaint} />
        </View>

        <Pressable
          onPress={onFullCheckIn}
          hitSlop={8}
          style={styles.deepLink}
        >
          <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
            Full wellness form →
          </Text>
        </Pressable>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  emojiWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 28 },
  textCol: { flex: 1, gap: 3 },
  deepLink: { alignSelf: 'flex-end', marginTop: 12 },
});
