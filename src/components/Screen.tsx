import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';

import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';

interface ScreenProps {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: Edge[];
  contentContainerStyle?: ViewStyle;
  background?: 'background' | 'surface';
  narrow?: boolean;
}

export function Screen({
  children,
  scroll = false,
  padded = true,
  edges,
  contentContainerStyle,
  background = 'background',
  narrow = false,
}: ScreenProps) {
  const safeEdges = edges ?? (Platform.OS === 'web' ? [] : ['top', 'bottom']);
  const theme = useTheme();
  const { isWide } = useResponsive();
  const bg = theme.colors[background];

  const desktopPadding = isWide && padded;
  const maxContentWidth = narrow ? 560 : 960;

  const content = (
    <View
      style={[
        padded && styles.padded,
        { flex: scroll ? undefined : 1 },
        desktopPadding && styles.desktopPadded,
        isWide && { maxWidth: maxContentWidth, width: '100%' as any, alignSelf: 'center' as const },
      ]}
    >
      {children}
    </View>
  );

  return (
    <SafeAreaView edges={isWide ? [] : safeEdges} style={[styles.flex, { backgroundColor: bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[
              styles.scrollContent,
              isWide && styles.scrollContentWide,
              contentContainerStyle,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        ) : (
          <View style={[styles.flex, isWide && styles.wideContainer]}>{content}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { paddingHorizontal: 20 },
  desktopPadded: { paddingHorizontal: 32, paddingTop: 12 },
  scrollContent: { paddingBottom: 24 },
  scrollContentWide: { alignItems: 'center' },
  wideContainer: { alignItems: 'center' },
});
