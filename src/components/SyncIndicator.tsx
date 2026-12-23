import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { interaction, motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { describeSyncError } from '@/services/pgErrors';
import { syncEngine } from '@/services/syncEngine';
import { isUserWrite, selectPendingCount, useSyncQueue } from '@/services/syncQueue';
import { useAuthStore } from '@/store/authStore';
import { USE_NATIVE_DRIVER } from '@/utils/animation';

import { Text } from './Text';

/**
 * Small chip that renders only when there are outstanding writes in the sync
 * queue. Tapping asks the engine to flush immediately (bypassing the backoff
 * wait).
 *
 * Two states, which used to look identical:
 *
 *   **pending**: writes are queued and will go out on their own. Calm and
 *   informational; there is nothing for the user to do.
 *   **failed**: a write actually errored. Now visually distinct (danger tone,
 *   an alert glyph) and self-announcing, rather than a warning-coloured chip
 *   that only revealed the problem if you happened to tap it.
 *
 * The failure message is `describeSyncError`'s plain-language one. The raw
 * driver string, "Cannot coerce the result to a single JSON object", is kept
 * for `__DEV__` only: it was useful for debugging without a console, and
 * useless to everyone else.
 */
/** How long the failure message stays up before fading out. */
const TOOLTIP_MS = 4000;

export function SyncIndicator() {
  const theme = useTheme();
  const userId = useAuthStore((s) => s.session?.user.id ?? s.profile?.id ?? null);
  const queued = useSyncQueue(selectPendingCount(userId));
  // Writes the server refused often enough to stop retrying. They are still on
  // this device, so they count as unsynced and a tap puts them back in line.
  const setAside = useSyncQueue(
    (s) => s.retired.filter((o) => o.userId === userId && isUserWrite(o)).length,
  );
  const count = queued + setAside;
  const firstError = useSyncQueue(
    (s) =>
      [...s.retired, ...s.ops].find((o) => o.userId === userId && isUserWrite(o) && o.lastError)
        ?.lastError ?? null,
  );
  const [showError, setShowError] = useState(false);
  const failed = firstError != null;
  const tooltipOpacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(() => {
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
    }, TOOLTIP_MS);
  }, [tooltipOpacity]);

  /** Auto-reveal on failure: a problem the user has to know about should not
   *  depend on them tapping a chip to discover it. Declared above the early
   *  return below so the hook order is stable across renders. */
  useEffect(() => {
    if (failed) show();
  }, [failed, show]);

  // Nothing queued, nothing to say.
  if (!userId || count === 0) return null;

  return (
    <View style={styles.wrapper}>
      <Pressable
        onPress={() => {
          if (setAside > 0) useSyncQueue.getState().requeueRetired(userId);
          void syncEngine.flush(userId, true);
          if (failed) show();
        }}
        accessibilityRole="button"
        accessibilityLabel={
          failed
            ? `Couldn't sync ${count} ${count === 1 ? 'change' : 'changes'}. Tap to try again.`
            : `${count} ${count === 1 ? 'change' : 'changes'} waiting to sync. Tap to sync now.`
        }
        style={({ pressed }) => [
          styles.chip,
          {
            backgroundColor: failed ? theme.colors.dangerSoft : theme.colors.backgroundDim,
            borderColor: failed ? theme.colors.danger : theme.colors.border,
          },
          pressed && { opacity: interaction.pressedSurfaceOpacity },
        ]}
      >
        {/* State is carried by shape as well as colour: an icon change, not a
            hue change alone, so it survives colour-blindness and greyscale. */}
        <Ionicons
          name={failed ? 'alert-circle' : 'cloud-upload-outline'}
          size={12}
          color={failed ? theme.colors.danger : theme.colors.textMuted}
        />
        <Text variant="caption" style={{ color: theme.colors.text, fontWeight: '600' }}>
          {failed ? 'Couldn’t sync' : `${count} unsynced`}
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
          <Text variant="caption" style={{ color: theme.colors.text }}>
            {describeSyncError(new Error(firstError))}
          </Text>
          {__DEV__ && (
            <Text variant="caption" color="textMuted" style={styles.rawError}>
              {firstError.length > 120 ? firstError.slice(0, 117) + '…' : firstError}
            </Text>
          )}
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
  rawError: { marginTop: spacing.xs, fontSize: 11 },
  tooltip: {
    marginTop: spacing['xs+'],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    maxWidth: 260,
  },
});
