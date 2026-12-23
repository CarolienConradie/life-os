import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import React from 'react';
import {
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';

import { safeEdges } from '@/components/safeEdges';
import { spacing } from '@/constants/theme';
import { useBottomPadding } from '@/hooks/useBottomPadding';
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
  /**
   * Fill the available width instead of capping content at a centred column.
   * Used by the desktop dashboard, whose multi-column layout should span the
   * whole content area rather than sitting in a 960px box with dead space
   * around it.
   */
  fluid?: boolean;
  /** Handle on the scroll view, see `useScrollAnchor`. Only used with `scroll`. */
  scrollRef?: React.Ref<ScrollView>;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollEventThrottle?: number;
}

/**
 * Native measures how far the view really overlaps the notch or the home
 * indicator, so naming both edges is safe there. Web adds the whole inset to
 * every edge it is given, so name only what nothing else covers: the tab bar
 * already clears the home indicator for the screens inside it.
 */
function defaultEdges(inTabs: boolean): Edge[] {
  if (Platform.OS !== 'web') return ['top', 'bottom'];
  return inTabs ? ['top', 'left', 'right'] : ['top', 'right', 'bottom', 'left'];
}

export function Screen({
  children,
  scroll = false,
  padded = true,
  edges,
  contentContainerStyle,
  background = 'background',
  narrow = false,
  fluid = false,
  scrollRef,
  onScroll,
  scrollEventThrottle,
}: ScreenProps) {
  const inTabs = React.useContext(BottomTabBarHeightContext) !== undefined;
  const homeIndicator = useBottomPadding();
  const padEdges = edges ?? defaultEdges(inTabs);
  const theme = useTheme();
  const { isWide } = useResponsive();
  // Content that scrolls runs under the home indicator and ends clear of it.
  // Padding the frame instead cuts it off above an empty band.
  const scrollsToEdge = scroll && !inTabs && !isWide && padEdges.includes('bottom');
  const framePadding = scrollsToEdge ? padEdges.filter((edge) => edge !== 'bottom') : padEdges;
  const bg = theme.colors[background];

  const desktopPadding = isWide && padded;
  const maxContentWidth = narrow ? 560 : 960;

  const content = (
    <View
      style={[
        padded && styles.padded,
        { flex: scroll ? undefined : 1 },
        desktopPadding && styles.desktopPadded,
        // Fluid: span the full width. Otherwise: cap and centre as a column.
        isWide &&
          (fluid
            ? { width: '100%' }
            : { maxWidth: maxContentWidth, width: '100%', alignSelf: 'center' as const }),
      ]}
    >
      {children}
    </View>
  );

  return (
    <SafeAreaView
      edges={isWide ? safeEdges() : safeEdges(...framePadding)}
      style={[styles.flex, { backgroundColor: bg }]}
      role="main"
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            onScroll={onScroll}
            scrollEventThrottle={scrollEventThrottle}
            style={styles.flex}
            contentContainerStyle={[
              { paddingBottom: spacing['2xl'] + (scrollsToEdge ? homeIndicator : 0) },
              isWide && !fluid && styles.scrollContentWide,
              contentContainerStyle,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        ) : (
          <View style={[styles.flex, isWide && !fluid && styles.wideContainer]}>{content}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { paddingHorizontal: spacing.xl },
  desktopPadded: { paddingHorizontal: spacing['4xl'], paddingTop: spacing.md },
  scrollContentWide: { alignItems: 'center' },
  wideContainer: { alignItems: 'center' },
});
