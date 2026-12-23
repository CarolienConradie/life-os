import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useContext } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { FadeInView } from '@/components/FadeInView';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useMilestoneStore } from '@/store/milestoneStore';

/**
 * A streak milestone, said once and briefly: "Morning meditation, 30 days in
 * a row." At the top of the screen so it never sits on the undo toast, which
 * carries an action. Tap to dismiss; it goes on its own after a few seconds.
 *
 * No confetti. The number is the moment; anything louder would turn a record
 * into a reward, and the app does not hand those out.
 */
export function MilestoneToast() {
  const theme = useTheme();
  const entry = useMilestoneStore((s) => s.entry);
  const dismiss = useMilestoneStore((s) => s.dismiss);
  // Below the status bar: a fixed 20pt put it under the clock and the
  // Dynamic Island on an iPhone.
  const statusBar = useContext(SafeAreaInsetsContext)?.top ?? 0;
  if (!entry) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: statusBar + spacing.xl }]}>
      <FadeInView>
        <Pressable
          onPress={dismiss}
          accessibilityRole="alert"
          accessibilityLabel={`${entry.habitName}, ${entry.mark} ${entry.unit} in a row`}
          style={[
            styles.toast,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <Ionicons name="flame" size={16} color={theme.colors.accent} />
          <Text variant="body" numberOfLines={2} style={styles.text}>
            <Text variant="bodyStrong">{entry.habitName}</Text>
            {`: ${entry.mark} ${entry.unit} in a row.`}
          </Text>
        </Pressable>
      </FadeInView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    zIndex: 1000,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 480,
  },
  text: { flexShrink: 1 },
});
