import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { INPUT_FONT_SIZE, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { formatDuration } from '@/utils';

import { Text } from './Text';

interface DurationPickerProps {
  /** Minutes, or undefined for "not set". */
  value?: number;
  onChange: (minutes: number | undefined) => void;
  /** Shown as the "no value" chip. Omit to require a value. */
  noneLabel?: string;
  /** Preset shortcuts, in minutes. */
  presets?: number[];
  /** Upper bound for the custom field (default 24h). */
  maxMinutes?: number;
}

const DEFAULT_PRESETS = [5, 15, 30, 45, 60, 120];

/**
 * Presets for the common cases plus a free field for everything else.
 *
 * Preset-only chips quietly made some durations unrepresentable: a 20-minute
 * task or a 90-minute routine had to be rounded to whatever chip was nearest.
 * The custom field accepts any whole number of minutes and shows back the
 * formatted result ("1h 35m"), so the chips stay as shortcuts rather than the
 * only vocabulary.
 */
export function DurationPicker({
  value,
  onChange,
  noneLabel = 'None',
  presets = DEFAULT_PRESETS,
  maxMinutes = 24 * 60,
}: DurationPickerProps) {
  const theme = useTheme();
  const isPreset = value !== undefined && presets.includes(value);
  const [custom, setCustom] = useState(!isPreset && value !== undefined);
  const [draft, setDraft] = useState(value ? String(value) : '');

  // Re-sync when the picker is reused for a different record (e.g. editing a
  // second task without unmounting).
  useEffect(() => {
    setDraft(value ? String(value) : '');
    setCustom(value !== undefined && !presets.includes(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = (raw: string) => {
    setDraft(raw);
    const n = Number(raw.replace(/[^0-9]/g, ''));
    if (!raw.trim() || Number.isNaN(n) || n <= 0) {
      onChange(undefined);
      return;
    }
    onChange(Math.min(maxMinutes, Math.round(n)));
  };

  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      aria-pressed={selected}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          backgroundColor: selected ? theme.colors.accent + '18' : 'transparent',
        },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Text variant="caption" color={selected ? 'accentDeep' : 'textSecondary'}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {noneLabel !== '' &&
          chip(noneLabel, value === undefined, () => {
            setCustom(false);
            setDraft('');
            onChange(undefined);
          })}
        {presets.map((m) =>
          chip(formatDuration(m), !custom && value === m, () => {
            setCustom(false);
            onChange(m);
          }),
        )}
        {chip(custom ? 'Custom' : '＋ Custom', custom, () => setCustom(true))}
      </View>

      {custom && (
        <View style={styles.customRow}>
          <Ionicons name="hourglass-outline" size={14} color={theme.colors.textMuted} />
          <TextInput
            value={draft}
            onChangeText={commit}
            keyboardType="number-pad"
            inputMode="numeric"
            placeholder="minutes"
            placeholderTextColor={theme.colors.textMuted}
            accessibilityLabel="Duration in minutes"
            style={[
              styles.input,
              {
                color: theme.colors.text,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
              },
            ]}
          />
          <Text variant="caption" color="textMuted">
            {value ? formatDuration(value) : 'minutes'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing['sm+'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing.sm,
    minWidth: 90,
    fontSize: INPUT_FONT_SIZE,
  },
});
