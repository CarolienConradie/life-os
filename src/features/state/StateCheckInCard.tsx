import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Pressable } from '@/components/Pressable';
import { ScaleSelector } from '@/components/ScaleSelector';
import { Text } from '@/components/Text';
import { STATE_SCALE_MAX, STATE_SCALE_MIN, type StateVariable } from '@/constants/dailyState';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { StateMeasure } from '@/types';
import { haptic } from '@/utils/haptics';

export type StateValues = Partial<Record<StateMeasure, number | null>>;

interface StateCheckInCardProps {
  variables: StateVariable[];
  values: StateValues;
  onChange: (id: StateMeasure, value: number | null) => void;
  /** Optional group heading rendered above the rows. */
  heading?: string;
}

/**
 * The daily state questionnaire, rendered as one scrollable stack of compact
 * 1–10 rows — the whole slot in a single thumb-scroll rather than a page each.
 *
 * Two rules here are measurement rules, not styling choices:
 *
 *   1. **Nothing is pre-selected.** An untouched scale renders empty and stays
 *      `null`. Seeding it at a mid-scale 6 would make "I didn't answer" and "I
 *      answered 6" the same number, which is exactly how imputed values got
 *      into the historical `wellness_checkins` rows.
 *   2. **Every row is clearable.** Answering by accident must be undoable back
 *      to unanswered, not merely to a different number.
 */
export function StateCheckInCard({ variables, values, onChange, heading }: StateCheckInCardProps) {
  const theme = useTheme();

  return (
    <View style={styles.wrap}>
      {heading && (
        <Text variant="label" color="textMuted" style={styles.heading}>
          {heading}
        </Text>
      )}

      {variables.map((v) => {
        const value = values[v.id] ?? null;
        const tone = v.inverse ? theme.colors.warning : theme.colors.accent;

        return (
          <Card key={v.id} padding={16} style={styles.row}>
            <View style={styles.head}>
              <Text variant="body" style={{ flex: 1 }}>
                {v.question}
              </Text>
              {value == null ? (
                <Text variant="caption" color="textMuted">
                  –
                </Text>
              ) : (
                <Text variant="subheading" style={{ color: tone }}>
                  {value}
                </Text>
              )}
            </View>

            <ScaleSelector
              // 0 fills no segments — the visual form of "not answered".
              value={value ?? 0}
              onChange={(n) => onChange(v.id, n)}
              min={STATE_SCALE_MIN}
              max={STATE_SCALE_MAX}
              color={tone}
              label={v.label}
            />

            <View style={styles.foot}>
              <Text variant="caption" color="textMuted">
                {v.lowLabel}
              </Text>
              {value == null ? (
                <Text variant="caption" color="textMuted">
                  Not answered
                </Text>
              ) : (
                <Pressable
                  onPress={() => {
                    haptic.select();
                    onChange(v.id, null);
                  }}
                  hitSlop={8}
                  style={styles.clear}
                  accessibilityRole="button"
                  accessibilityLabel={`Clear ${v.label}`}
                >
                  <Text variant="caption" color="textMuted">
                    Clear
                  </Text>
                </Pressable>
              )}
              <Text variant="caption" color="textMuted">
                {v.highLabel}
              </Text>
            </View>
          </Card>
        );
      })}
    </View>
  );
}

/** How many of `variables` have an answer — drives the "skip is fine" copy and
 *  the guard that stops an all-blank slot being written as a row. */
export function answeredIn(variables: StateVariable[], values: StateValues): number {
  return variables.filter((v) => values[v.id] != null).length;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing['sm+'] },
  heading: { marginTop: spacing.xs, marginBottom: spacing['2xs'] },
  row: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  // Big enough to press without hitting the scale above it.
  clear: { minHeight: 24, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
});
