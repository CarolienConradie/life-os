import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';

export function WebFrame({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const { isWeb, isWide, isMobileWeb } = useResponsive();

  if (!isWeb) return <>{children}</>;

  // Real mobile devices get full-screen — no decorative frame
  if (isMobileWeb) return <>{children}</>;

  if (isWide) {
    return (
      <View style={[styles.desktopOuter, { backgroundColor: theme.colors.backgroundDim }]}>
        <View style={[styles.desktopContent, { backgroundColor: theme.colors.background }]}>
          {children}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.mobileOuter, { backgroundColor: theme.colors.backgroundDim }]}>
      <View
        style={[
          styles.mobileFrame,
          { backgroundColor: theme.colors.background, borderColor: theme.colors.borderSoft },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mobileOuter: { flex: 1, alignItems: 'center' },
  mobileFrame: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  desktopOuter: {
    flex: 1,
    flexDirection: 'row',
  },
  desktopContent: {
    flex: 1,
  },
});
