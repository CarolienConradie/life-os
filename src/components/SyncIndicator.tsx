import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { syncEngine } from '@/services/syncEngine';
import { selectPendingCount, useSyncQueue } from '@/services/syncQueue';
import { useAuthStore } from '@/store/authStore';
import { USE_NATIVE_DRIVER } from '@/utils/animation';

import { Text } from './Text';

/**
 * Small chip that renders only when there are outstanding writes in the sync
 * queue. Tapping asks the engine to flush immediately (bypassing the backoff
 * wait). If the retry fails, a tooltip drops down with the error message for a
 * few seconds so you can debug without the browser console.
 */
export function SyncIndicator() {
  const theme = useTheme();
  const userId = useAuthStore((s) => s.session?.user.id ?? s.profile?.id ?? null);
  const count = useSyncQueue(selectPendingCount(userId));
  const firstError = useSyncQueue(
    (s) => s.ops.find((o) => o.userId === userId && o.lastError)?.lastError ?? null,
  );
  const [showError, setShowError] = useState(false);
  const tooltipOpacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (!userId || count === 0) return null;

  const show = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setShowError(true);
    Animated.timing(tooltipOpacity, {
      toValue: 1,
      duration: motion.duration.fast,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
    timerRef.current = setTimeout(() => {
      Animated.timing(tooltipOpacity, {
        toValue: 0,
        duration: motion.duration.base,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start(() => setShowError(false));
    }, 4000);
  };

  return (
    <View style={styles.wrapper}>
      <Pressable
        onPress={() => {
          void syncEngine.flush(userId, true);
          if (firstError) show();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${count} unsynced changes. Tap to retry.`}
        style={({ pressed }) => [
          styles.chip,
          {
            backgroundColor: theme.colors.warningSoft ?? theme.colors.backgroundDim,
            borderColor: theme.colors.border,
          },
          pressed && { opacity: 0.75 },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: theme.colors.warning }]} />
        <Text variant="caption" style={{ color: theme.colors.text, fontWeight: '600' }}>
          {count} unsynced
        </Text>
        <Ionicons name="refresh" size={12} color={theme.colors.textMuted} />
      </Pressable>
      {showError && firstError && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tooltip,
            {
              backgroundColor: theme.colors.dangerSoft,
              opacity: tooltipOpacity,
            },
          ]}
        >
          <Text
            variant="caption"
            style={{ color: theme.colors.text, fontSize: 11, lineHeight: 15 }}
          >
            {firstError.length > 120 ? firstError.slice(0, 117) + '…' : firstError}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: 'flex-end' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
  },
  tooltip: {
    marginTop: spacing['xs+'],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    maxWidth: 260,
  },
});
