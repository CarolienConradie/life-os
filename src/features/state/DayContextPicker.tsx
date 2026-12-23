import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { DayContextKind } from '@/types';
import { haptic } from '@/utils/haptics';

interface ContextOption {
  kind: DayContextKind;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

/**
 * The closed set, in the order they're offered. `other` is last and carries the
 * long tail: the note field is where the detail goes.
 */
export const CONTEXT_OPTIONS: ContextOption[] = [
  { kind: 'illness', label: 'Unwell', icon: 'thermometer-outline' },
  { kind: 'travel', label: 'Travel', icon: 'airplane-outline' },
  { kind: 'deadline', label: 'Deadline', icon: 'alarm-outline' },
  { kind: 'social', label: 'Social', icon: 'people-outline' },
  { kind: 'conflict', label: 'Conflict', icon: 'flash-outline' },
  { kind: 'holiday', label: 'Holiday', icon: 'sunny-outline' },
  { kind: 'good_event', label: 'Good day', icon: 'sparkles-outline' },
  { kind: 'other', label: 'Other', icon: 'ellipsis-horizontal' },
];

interface DayContextPickerProps {
  /** Kinds already recorded for the day. */
  selected: DayContextKind[];
  onToggle: (kind: DayContextKind) => void;
}

/**
 * Tag anything unusual about the day.
 *
 * Its whole purpose is to make outliers explicable: without it an unusually bad
 * week is unexplained variance, and with it "unwell" and "deadline" become
 * variables the analysis can condition on. Multi-select, because ill *and*
 * travelling is two facts about one day.
 *
 * Phrased as a neutral observation, not a judgement: "Anything unusual about
 * today?" rather than anything that implies a day needs an excuse.
 */
export function DayContextPicker({ selected, onToggle }: DayContextPickerProps) {
  const theme = useTheme();

  return (
    <View style={styles.wrap}>
      <Text variant="label" color="textMuted">
        Anything unusual about today?
      </Text>
      <Text variant="caption" color="textMuted">
        Optional. It helps explain an odd day later on.
      </Text>

      <View style={styles.grid}>
        {CONTEXT_OPTIONS.map((option) => {
          const active = selected.includes(option.kind);
          return (
            <Pressable
              key={option.kind}
              onPress={() => {
                haptic.select();
                onToggle(option.kind);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              aria-pressed={active}
              accessibilityLabel={option.label}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: active ? theme.colors.accentSoft : 'transparent',
                  borderColor: active ? theme.colors.accent : theme.colors.border,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name={option.icon}
                size={14}
                color={active ? theme.colors.accentDeep : theme.colors.textMuted}
              />
              <Text variant="caption" color={active ? 'accentDeep' : 'textMuted'}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing['xs+'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing['xs+'] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
  },
});
