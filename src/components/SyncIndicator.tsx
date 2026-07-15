import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import { syncEngine } from '@/services/syncEngine';
import { selectPendingCount, useSyncQueue } from '@/services/syncQueue';
import { useAuthStore } from '@/store/authStore';

import { Text } from './Text';

/**
 * Small chip that renders only when there are outstanding writes in the sync
 * queue. Tapping asks the engine to flush immediately (bypassing the backoff
 * wait) — the user gets a way to say "try again now" without any settings dive.
 *
 * Shows the last error message after a failed retry so you can debug without
 * needing the browser console.
 */
export function SyncIndicator() {
  const theme = useTheme();
  const userId = useAuthStore((s) => s.session?.user.id ?? s.profile?.id ?? null);
  const count = useSyncQueue(selectPendingCount(userId));
  const firstError = useSyncQueue(
    (s) => s.ops.find((o) => o.userId === userId && o.lastError)?.lastError ?? null,
  );
  const [showError, setShowError] = useState(false);

  if (!userId || count === 0) return null;

  return (
    <Pressable
      onPress={() => {
        if (showError) setShowError(false);
        void syncEngine.flush(userId, true);
        setShowError(true);
        setTimeout(() => setShowError(false), 4000);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${count} unsynced changes. Tap to retry. Last error: ${firstError ?? 'none'}`}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor:
            showError && firstError
              ? (theme.colors.dangerSoft ?? '#3a1a1a')
              : (theme.colors.warningSoft ?? theme.colors.backgroundDim),
          borderColor: theme.colors.border,
        },
        pressed && { opacity: 0.75 },
      ]}
    >
      <View
        style={[
          styles.dot,
          { backgroundColor: showError && firstError ? theme.colors.danger : theme.colors.warning },
        ]}
      />
      <Text variant="caption" style={{ color: theme.colors.text, fontWeight: '600' }}>
        {showError && firstError ? `${firstError}` : `${count} unsynced`}
      </Text>
      <Ionicons name="refresh" size={12} color={theme.colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
