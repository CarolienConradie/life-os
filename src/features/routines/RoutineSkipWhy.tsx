import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { Input } from '@/components/Input';
import { Text } from '@/components/Text';
import { SKIP_REASONS } from '@/constants/skipReasons';
import { spacing } from '@/constants/theme';
import { useRoutinesStore } from '@/store/routinesStore';
import type { ISODateString, Routine } from '@/types';
import { SKIP_NOTE_MAX, skipNoteOn } from '@/utils';

/**
 * Why it was skipped — asked after the skip, never before it, so letting a
 * routine go stays one tap. Optional and never preselected: no reason is a
 * legitimate answer, and tapping the chosen one again clears it. The note is
 * kept when the field is left.
 */
export function RoutineSkipWhy({ routine, date }: { routine: Routine; date: ISODateString }) {
  const setSkipReason = useRoutinesStore((s) => s.setSkipReason);
  const saved = skipNoteOn(routine, date);
  const [note, setNote] = useState(saved?.note ?? '');

  const saveNote = () => {
    if ((saved?.note ?? '') === note.trim()) return;
    void setSkipReason(routine.id, date, { reason: saved?.reason, note });
  };

  return (
    <View style={styles.wrap}>
      <Text variant="label" color="textMuted" style={styles.label}>
        Why? (optional)
      </Text>
      <View style={styles.reasons}>
        {SKIP_REASONS.map((r) => (
          <Chip
            key={r.value}
            label={r.label}
            selected={saved?.reason === r.value}
            onPress={() =>
              void setSkipReason(routine.id, date, {
                reason: saved?.reason === r.value ? undefined : r.value,
                note: note || saved?.note,
              })
            }
          />
        ))}
      </View>
      <Input
        accessibilityLabel="Why, in your words"
        value={note}
        onChangeText={(t) => setNote(t.slice(0, SKIP_NOTE_MAX))}
        onBlur={saveNote}
        onSubmitEditing={saveNote}
        placeholder="A note, if you like"
        containerStyle={styles.note}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.lg },
  label: { marginBottom: spacing.sm, marginLeft: spacing['2xs'] },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  note: { marginTop: spacing.md },
});
