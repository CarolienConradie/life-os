import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { TIME_BLOCKS } from '@/constants/routines';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { formatClock } from '@/utils';

interface TimeBlockSheetProps {
  visible: boolean;
  current?: string;
  onPick: (time?: string) => void;
  onClose: () => void;
}

/**
 * Assigns a time block to a routine step: the common half-hour presets, plus a
 * picker for anything else. Preset-only chips made times like 06:40 or 07:15
 * simply unrepresentable — you had to round your real routine to the nearest
 * offered slot.
 */
export function TimeBlockSheet({ visible, current, onPick, onClose }: TimeBlockSheetProps) {
  const theme = useTheme();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.scrim }]}
        onPress={onClose}
      />
      <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
        <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
        <View style={styles.header}>
          <Text variant="heading">Time block</Text>
          <IconButton
            icon="close"
            tone="soft"
            size={18}
            onPress={onClose}
            accessibilityLabel="Close"
          />
        </View>

        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.chips}>
            {TIME_BLOCKS.map((t) => (
              <Chip
                key={t}
                label={formatClock(t)}
                selected={current === t}
                onPress={() => {
                  onPick(t);
                  onClose();
                }}
              />
            ))}
          </View>

          <View style={styles.customRow}>
            <Text variant="caption" color="textMuted">
              Or pick any time
            </Text>
            <TimePicker
              label="Custom time"
              allowClear={false}
              value={current && !TIME_BLOCKS.includes(current) ? current : undefined}
              onChange={(v) => {
                if (!v) return;
                onPick(v);
                onClose();
              }}
            />
          </View>
        </ScrollView>

        {current && (
          <Pressable
            onPress={() => {
              onPick(undefined);
              onClose();
            }}
            style={styles.clear}
          >
            <Text variant="bodyStrong" color="danger">
              Remove time
            </Text>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '70%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['sm+'],
    paddingBottom: spacing['3xl'],
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    // colour applied inline from the theme (see the handle View)
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  scroll: { flexGrow: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingBottom: spacing.sm },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingTop: spacing['xs+'],
    paddingBottom: spacing.xs,
  },
  clear: { alignItems: 'center', paddingTop: spacing['md+'] },
});
