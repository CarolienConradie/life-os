import React, { useEffect, useRef } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconButton } from '@/components/IconButton';
import { safeEdges } from '@/components/safeEdges';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import { createFocusReturn, focusDocument } from '@/utils/focusReturn';

interface SheetOrModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Fixed footer (e.g. save button). Sits below the scrollable body. */
  footer?: React.ReactNode;
  /** Optional trailing element in the header, right of the close button. */
  headerRight?: React.ReactNode;
  /**
   * Scroll the body when it outgrows the sheet.
   *
   * Off by default because the composers bring their own `ScrollView` (often a
   * `KeyboardAwareScrollView`), and nesting two would break both. Any sheet
   * whose height depends on the user's data — a list of routines to swap to, a
   * set of actions — should turn this on: the card is capped at 88/92% of the
   * screen and clips, so without it the last rows are simply unreachable.
   */
  scroll?: boolean;
  children: React.ReactNode;
}

/**
 * Presentation wrapper for composer/editor UIs:
 *   - Mobile: bottom sheet that slides up.
 *   - Desktop (isWide): centered card modal that fades in.
 *
 * Contains the backdrop, safe-area handling, and header with close button so
 * callers only focus on their form contents.
 */
export function SheetOrModal({
  visible,
  onClose,
  title,
  footer,
  headerRight,
  scroll = false,
  children,
}: SheetOrModalProps) {
  const theme = useTheme();
  const { isWide } = useResponsive();

  // Web keyboard users: closing the sheet unmounts whatever had focus inside
  // it, dropping focus to <body>, so the next Tab starts from the top of the
  // page. Note the control that opened the sheet, and give focus back to it.
  //
  // The capture happens during the opening *render*, deliberately: no DOM
  // change has been committed yet, so the focused element is still the control
  // the user activated. By the time any effect here runs, the sheet's first
  // field has already taken focus in a layout effect. See utils/focusReturn.
  const focusReturn = useRef(createFocusReturn()).current;
  const wasOpen = useRef(false);
  if (Platform.OS === 'web' && visible && !wasOpen.current) {
    focusReturn.capture(focusDocument());
  }
  wasOpen.current = visible;
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return;
    return () => focusReturn.restore();
  }, [visible, focusReturn]);

  const body = scroll ? (
    <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  ) : (
    <View style={styles.body}>{children}</View>
  );

  const header = (
    <View style={styles.header}>
      <Text variant="heading">{title}</Text>
      <View style={styles.headerRight}>
        {headerRight}
        <IconButton
          icon="close"
          tone="soft"
          size={18}
          onPress={onClose}
          accessibilityLabel="Close"
        />
      </View>
    </View>
  );

  if (isWide) {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        {/* The backdrop is a *sibling* of the card, never its parent — the same
            shape the mobile branch below already uses.

            It used to wrap the card, which on react-native-web made every field
            in every composer a descendant of a real focusable
            `<button aria-label="Close">`. That put a dismiss control in the tab
            order ahead of the form it contained, so a Tab out of a field could
            land on it and the next Space or Enter would close the sheet mid-edit
            — and it nested interactive elements inside a button, which is
            invalid HTML the console was already flagging. The inner
            `stopPropagation` only ever patched the mouse half of that problem;
            keyboard activation of an ancestor button does not propagate, so
            there was nothing to stop. */}
        {/* Dismiss-on-tap for the mouse, deliberately out of the tab order:
            the header's close button is the keyboard and screen-reader way out,
            and a full-screen second control labelled "Close" only adds a focus
            stop that can be activated without the user seeing what they hit. */}
        <Pressable
          focusable={false}
          importantForAccessibility="no"
          accessibilityElementsHidden
          style={[styles.centerBackdrop, { backgroundColor: theme.colors.scrim }]}
          onPress={onClose}
        />
        <View style={styles.centerWrap} pointerEvents="box-none">
          <View
            accessibilityViewIsModal
            style={[
              styles.centerCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                ...(theme.shadow.lg as object),
              },
            ]}
          >
            {header}
            {body}
            {footer && <View style={styles.footer}>{footer}</View>}
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        focusable={false}
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[styles.mobileBackdrop, { backgroundColor: theme.colors.scrim }]}
        onPress={onClose}
      />
      {/* Traps screen-reader focus inside the sheet: without it, VoiceOver
          keeps walking the dimmed screen behind the scrim. */}
      <SafeAreaView
        accessibilityViewIsModal
        edges={safeEdges('bottom')}
        style={styles.sheetWrap}
        pointerEvents="box-none"
      >
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          {header}
          {body}
          {footer && <View style={styles.footer}>{footer}</View>}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  centerBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing['2xl'],
  },
  centerCard: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '88%',
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  mobileBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: spacing.sm,
  },
  handle: {
    width: 44,
    height: 4,
    borderRadius: radius.full,
    alignSelf: 'center',
    marginTop: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['md+'],
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  body: { flexShrink: 1 },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
});
