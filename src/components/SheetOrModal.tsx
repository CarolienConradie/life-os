import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';

interface SheetOrModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Fixed footer (e.g. save button). Sits below the scrollable body. */
  footer?: React.ReactNode;
  /** Optional trailing element in the header, right of the close button. */
  headerRight?: React.ReactNode;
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
  children,
}: SheetOrModalProps) {
  const theme = useTheme();
  const { isWide } = useResponsive();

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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={[styles.centerBackdrop, { backgroundColor: theme.colors.scrim }]}
          onPress={onClose}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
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
            <View style={styles.body}>{children}</View>
            {footer && <View style={styles.footer}>{footer}</View>}
          </Pressable>
        </Pressable>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        style={[styles.mobileBackdrop, { backgroundColor: theme.colors.scrim }]}
        onPress={onClose}
      />
      {/* Traps screen-reader focus inside the sheet: without it, VoiceOver
          keeps walking the dimmed screen behind the scrim. */}
      <SafeAreaView
        accessibilityViewIsModal
        edges={['bottom']}
        style={styles.sheetWrap}
        pointerEvents="box-none"
      >
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          {header}
          <View style={styles.body}>{children}</View>
          {footer && <View style={styles.footer}>{footer}</View>}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  centerBackdrop: {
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
