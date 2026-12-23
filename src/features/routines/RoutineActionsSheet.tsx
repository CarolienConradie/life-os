import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionRow } from '@/components/ActionRow';
import { SheetOrModal } from '@/components/SheetOrModal';
import { spacing } from '@/constants/theme';
import type { Routine } from '@/types';

/**
 * What can be done to a routine as a whole, from its card. Three icons on the
 * card left its name about 120px on a phone, with Delete a thumb's width from
 * Duplicate.
 */
export function RoutineActionsSheet({
  routine,
  onClose,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  /** The routine the menu was opened for, or null when closed. */
  routine: Routine | null;
  onClose: () => void;
  onEdit: (routine: Routine) => void;
  onDuplicate: (routine: Routine) => void;
  onDelete: (routine: Routine) => void;
}) {
  if (!routine) return null;
  const run = (fn: (routine: Routine) => void) => () => {
    onClose();
    fn(routine);
  };
  return (
    <SheetOrModal visible onClose={onClose} title={routine.name} scroll>
      <View style={styles.body}>
        <ActionRow icon="create-outline" label="Edit" onPress={run(onEdit)} />
        <ActionRow icon="copy-outline" label="Duplicate" onPress={run(onDuplicate)} />
        <ActionRow icon="trash-outline" label="Delete" danger onPress={run(onDelete)} />
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.sm },
});
