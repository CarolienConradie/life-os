import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { TIME_BLOCKS } from '@/constants/routines';
import { spacing } from '@/constants/theme';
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
 * simply unrepresentable: you had to round your real routine to the nearest
 * offered slot.
 */
export function TimeBlockSheet({ visible, current, onPick, onClose }: TimeBlockSheetProps) {
  // The shared sheet: a tray on a phone, a card in the middle on a desktop. It
  // was its own bottom tray, stretched across the whole window there.
  return (
    <SheetOrModal
      visible={visible}
      onClose={onClose}
      title="Time block"
      scroll
      footer={
        current ? (
          <Pressable
            accessibilityRole="button"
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
        ) : undefined
      }
    >
      <View style={styles.body}>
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
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingBottom: spacing.sm },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingTop: spacing['xs+'],
    paddingBottom: spacing.xs,
  },
  clear: { alignItems: 'center' },
});
