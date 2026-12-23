import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Switch } from '@/components/Switch';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { RoutineStep } from '@/types';
import { STEP_NOTE_MAX, stepLink } from '@/utils';

export type StepDetails = Pick<RoutineStep, 'note' | 'url' | 'optional' | 'days' | 'emoji'>;

interface StepDetailsSheetProps {
  /** The step being edited, or null when closed. */
  step: (StepDetails & { title: string }) | null;
  onSave: (details: StepDetails) => void;
  onClose: () => void;
}

const QUICK_EMOJI = ['🧘', '🚿', '☕', '💧', '📖', '🏃', '🛏️', '🦷', '📝', '🎧'];

const DAYS = [
  { label: 'Mon', name: 'Monday', value: 1 },
  { label: 'Tue', name: 'Tuesday', value: 2 },
  { label: 'Wed', name: 'Wednesday', value: 3 },
  { label: 'Thu', name: 'Thursday', value: 4 },
  { label: 'Fri', name: 'Friday', value: 5 },
  { label: 'Sat', name: 'Saturday', value: 6 },
  { label: 'Sun', name: 'Sunday', value: 0 },
];

/**
 * A step's details, behind its ⋯ so the row stays one line: an emoji, a note
 * shown under it in the player, a link it opens, whether it is optional, and
 * days of its own. The parent mounts it keyed by step, so it opens on that
 * step's values.
 */
export function StepDetailsSheet({ step, onSave, onClose }: StepDetailsSheetProps) {
  const theme = useTheme();
  const [emoji, setEmoji] = useState(step?.emoji ?? '');
  const [note, setNote] = useState(step?.note ?? '');
  const [url, setUrl] = useState(step?.url ?? '');
  const [optional, setOptional] = useState(!!step?.optional);
  const [days, setDays] = useState<number[]>(step?.days ?? []);
  if (!step) return null;

  const name = step.title.trim() || 'this step';
  const badLink = url.trim() !== '' && !stepLink({ id: '', title: '', url });

  function save() {
    if (badLink) return;
    onSave({
      emoji: emoji.trim() || undefined,
      note: note.trim() || undefined,
      url: url.trim() || undefined,
      optional: optional || undefined,
      days: days.length > 0 ? [...days].sort((a, b) => a - b) : undefined,
    });
    onClose();
  }

  return (
    <SheetOrModal visible onClose={onClose} title={`About ${name}`} scroll>
      <View style={styles.body}>
        <View>
          <Text variant="label" color="textMuted" style={styles.label}>
            Emoji
          </Text>
          <View style={styles.emojiRow}>
            {QUICK_EMOJI.map((e) => (
              <Pressable
                key={e}
                onPress={() => setEmoji((cur) => (cur === e ? '' : e))}
                accessibilityRole="button"
                accessibilityLabel={`Emoji ${e}`}
                accessibilityState={{ selected: emoji === e }}
                aria-pressed={emoji === e}
                style={[
                  styles.emoji,
                  {
                    borderColor: emoji === e ? theme.colors.primary : theme.colors.border,
                    backgroundColor: emoji === e ? theme.colors.primary + '22' : 'transparent',
                  },
                ]}
              >
                <Text variant="body">{e}</Text>
              </Pressable>
            ))}
          </View>
          <Input
            accessibilityLabel="Emoji, typed"
            placeholder="Or type one"
            value={emoji}
            onChangeText={(t) => setEmoji(t.slice(0, 8))}
            containerStyle={styles.emojiInput}
          />
        </View>

        <Input
          label="Note"
          placeholder="Shown under the step while you run it"
          value={note}
          onChangeText={(t) => setNote(t.slice(0, STEP_NOTE_MAX))}
          multiline
          hint={`${note.length}/${STEP_NOTE_MAX}`}
        />

        <Input
          label="Link"
          placeholder="https://… a playlist, a guided meditation"
          value={url}
          onChangeText={setUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          error={badLink ? 'A link starting with https:// or http://' : undefined}
        />

        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <Text variant="bodyStrong">Optional</Text>
            <Text variant="caption" color="textMuted">
              Shown and can be done, never asked for: the routine finishes without it.
            </Text>
          </View>
          <Switch
            value={optional}
            onValueChange={setOptional}
            accessibilityLabel={`${name} is optional`}
          />
        </View>

        <View>
          <Text variant="label" color="textMuted" style={styles.label}>
            Its own days{' '}
            <Text variant="caption" color="textMuted">
              {days.length === 0 ? '(every day the routine runs)' : ''}
            </Text>
          </Text>
          <View style={styles.dayRow}>
            {DAYS.map((d) => {
              const selected = days.includes(d.value);
              return (
                <Pressable
                  key={d.value}
                  onPress={() =>
                    setDays((prev) =>
                      prev.includes(d.value)
                        ? prev.filter((v) => v !== d.value)
                        : [...prev, d.value],
                    )
                  }
                  accessibilityRole="button"
                  accessibilityLabel={d.name}
                  accessibilityState={{ selected }}
                  aria-pressed={selected}
                  style={[
                    styles.day,
                    {
                      borderColor: selected ? theme.colors.primary : theme.colors.border,
                      backgroundColor: selected ? theme.colors.primary + '22' : 'transparent',
                    },
                  ]}
                >
                  <Text variant="caption" color={selected ? 'text' : 'textMuted'}>
                    {d.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Button label="Done" onPress={save} disabled={badLink} />
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.lg },
  label: { marginBottom: spacing.sm },
  emojiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  emoji: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiInput: { marginTop: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  dayRow: { flexDirection: 'row', gap: spacing['xs+'] },
  day: {
    flex: 1,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
