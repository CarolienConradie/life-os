import React, { createContext, useContext, useEffect, useId, useRef } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { Toasts } from '@/components/Toasts';
import { radius, spacing } from '@/constants/theme';
import { useBottomPadding } from '@/hooks/useBottomPadding';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useResponsive } from '@/hooks/useResponsive';
import { useSheetDrag } from '@/hooks/useSheetDrag';
import { useTheme } from '@/hooks/useTheme';
import { useOpenSheetsStore } from '@/store/openSheetsStore';
import { createFocusReturn, focusDocument } from '@/utils/focusReturn';

/** The tray something is drawn in, if it is in one. */
const InSheet = createContext<string | null>(null);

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
  /** For something small on a desktop: a calendar, a question. */
  narrow?: boolean;
  /** Full height whatever is in it, so moving between steps doesn't resize it. */
  tall?: boolean;
  children: React.ReactNode;
}

/**
 * How anything opens on top of where you are, to look at or to change:
 *   - Mobile: a tray that slides up, and closes when pulled down.
 *   - Desktop (isWide): the same thing as a pop-up in the middle.
 * A place you go to (Settings, a list, History) is a screen instead. One that
 * is opened by navigating to it uses `useSheetRoute`.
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
  narrow = false,
  tall = false,
  children,
}: SheetOrModalProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const drag = useSheetDrag(onClose);
  const id = useId();
  const from = useContext(InSheet);
  // Something is open under this one. Until it has reported itself, and once it
  // has started to close, whatever is open is under it.
  const over = useOpenSheetsStore((s) => {
    const at = s.open.findIndex((o) => o.id === id);
    return at < 0 ? s.open.length > 0 : at > 0;
  });
  const { isWide } = useResponsive();
  const bottomPadding = useBottomPadding(spacing.sm);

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

  const opened = useOpenSheetsStore((s) => s.opened);
  const closed = useOpenSheetsStore((s) => s.closed);
  useEffect(() => {
    if (!visible) return;
    opened({ id, from });
    return () => closed(id);
  }, [visible, id, from, opened, closed]);

  const bodyStyle = [styles.body, tall && styles.fill];
  const content = <InSheet.Provider value={id}>{children}</InSheet.Provider>;
  const body = scroll ? (
    <ScrollView
      style={bodyStyle}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {content}
    </ScrollView>
  ) : (
    <View style={bodyStyle}>{content}</View>
  );

  // Over another tray the screen is dark already: a calendar in a form in a
  // task turned what was behind them black.
  const dimming = { backgroundColor: theme.colors.scrim, opacity: over ? 0.4 : 1 };
  // The slide moves everything in the modal, so the dimming came up the screen
  // with the tray, a dark edge above it. It fades instead, reaching a screen
  // higher so that it covers all of this one wherever the slide has got to.
  const fade =
    Platform.OS === 'web' && !reduced
      ? [styles.reach, visible ? styles.fadeIn : styles.fadeOut]
      : null;

  const header = (
    <View style={styles.header}>
      <Text variant="heading" style={styles.title}>
        {title}
      </Text>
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
      <Modal
        visible={visible}
        transparent
        animationType={reduced ? 'none' : 'fade'}
        onRequestClose={onClose}
      >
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
          style={[styles.backdrop, dimming]}
          onPress={onClose}
        />
        <View accessibilityViewIsModal style={styles.centerWrap} pointerEvents="box-none">
          <View
            style={[
              styles.centerCard,
              narrow && styles.centerCardNarrow,
              tall && styles.centerCardTall,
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
          <Toasts sheet={id} />
        </View>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <Pressable
        focusable={false}
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[styles.backdrop, dimming, fade]}
        onPress={onClose}
      />
      {/* Traps screen-reader focus inside the sheet: without it, VoiceOver
          keeps walking the dimmed screen behind the scrim. */}
      <View accessibilityViewIsModal style={styles.sheetWrap} pointerEvents="box-none">
        <View
          testID="sheet"
          style={[
            styles.sheet,
            tall && styles.sheetTall,
            { backgroundColor: theme.colors.surface, paddingBottom: bottomPadding },
            drag.style,
          ]}
        >
          <View testID="sheet-top" style={styles.grab} {...drag.handlers}>
            <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
            {header}
          </View>
          {body}
          {footer && <View style={styles.footer}>{footer}</View>}
        </View>
        <Toasts sheet={id} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  reach: { top: '-100%' },
  fadeIn: {
    animationKeyframes: { '0%': { opacity: 0 } },
    animationDuration: '250ms',
  } as unknown as ViewStyle,
  fadeOut: {
    animationKeyframes: { '100%': { opacity: 0 } },
    animationDuration: '250ms',
    animationFillMode: 'forwards',
  } as unknown as ViewStyle,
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
  centerCardNarrow: { maxWidth: 400 },
  centerCardTall: { height: '88%', maxHeight: 720 },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  sheetTall: { height: '92%' },
  // Pulling it is not scrolling the page behind.
  grab: { touchAction: 'none' } as unknown as ViewStyle,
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
  title: { flex: 1 },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  body: { flexShrink: 1 },
  fill: { flexGrow: 1 },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
});
