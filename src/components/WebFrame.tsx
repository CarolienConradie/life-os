import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';

export function WebFrame({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const { isWeb, isWide, isMobileWeb } = useResponsive();

  if (!isWeb) return <>{children}</>;

  // Real mobile devices get full-screen — no decorative frame. So does the
  // e-ink preview: the planner runs the app edge to edge, and the preview is
  // only useful at the device's own width.
  if (isMobileWeb || theme.isEink) return <>{children}</>;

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
