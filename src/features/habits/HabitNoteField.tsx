import React, { useEffect, useRef, useState } from 'react';

import { Input } from '@/components/Input';
import { useHabitsStore } from '@/store/habitsStore';
import type { Habit, ISODateString } from '@/types';
import { NOTE_MAX, noteOn } from '@/utils';

/**
 * The note on one day of one habit, in the day sheet.
 *
 * Saved when the field is left and when the sheet closes — no Save button to
 * forget. A blank field removes the note.
 */
export function HabitNoteField({ habit, date }: { habit: Habit; date: ISODateString }) {
  const setNote = useHabitsStore((s) => s.setNote);
  const saved = noteOn(habit, date);
  const [text, setText] = useState(saved);
  // What to save on close, read in the unmount cleanup without re-running it.
  const pending = useRef({ id: habit.id, date, text, saved });
  pending.current = { id: habit.id, date, text, saved };

  useEffect(() => setText(noteOn(habit, date)), [habit.id, date]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      const p = pending.current;
      if (p.text.trim() !== p.saved) void setNote(p.id, p.date, p.text);
    },
    [setNote],
  );

  return (
    <Input
      value={text}
      onChangeText={setText}
      onBlur={() => {
        if (text.trim() !== saved) void setNote(habit.id, date, text);
      }}
      placeholder="A note about this day (optional)"
      multiline
      maxLength={NOTE_MAX}
      hint={text.length > NOTE_MAX - 50 ? `${NOTE_MAX - text.length} characters left` : undefined}
      accessibilityLabel={`Note for ${habit.name} on this day`}
    />
  );
}
