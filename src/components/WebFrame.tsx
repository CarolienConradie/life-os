import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';

/**
 * On the web, LifeOS is the same mobile-first app — so instead of stretching it
 * across a desktop, we centre it in an app-width column against a dimmed
 * surround. On native this is a no-op passthrough (zero impact on iOS/Android).
 */
export function WebFrame({ children }: { children: React.ReactNode }) {
  const theme = useTheme();

  if (Platform.OS !== 'web') return <>{children}</>;

  return (
    <View style={[styles.outer, { backgroundColor: theme.colors.backgroundDim }]}>
      <View
        style={[
          styles.frame,
          { backgroundColor: theme.colors.background, borderColor: theme.colors.borderSoft },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center' },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
});
