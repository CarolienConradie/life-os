import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';
import { DEMO_BANNER_TEXT } from '@/constants/demo';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

/**
 * The strip across the top of the public demo build, so nobody mistakes the
 * seeded data for a real account or expects what they change to follow them.
 * Rendered only when EXPO_PUBLIC_DEMO=1 (see App.tsx).
 */
export function DemoBanner() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: theme.colors.accentSoft, paddingTop: insets.top + spacing.xs },
      ]}
      accessibilityRole="summary"
      testID="demo-banner"
    >
      <Text variant="caption" color="accentDeep" center>
        {DEMO_BANNER_TEXT}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { paddingBottom: spacing.xs, paddingHorizontal: spacing.lg },
});
