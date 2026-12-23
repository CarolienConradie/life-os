import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { DatePicker } from '@/components/DatePicker';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { ruleLabel } from '@/constants/tasks';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { ISODateString } from '@/types';

import {
  monthOnOptions,
  presetDraft,
  type RepeatDraft,
  type RepeatKind,
  ruleFromDraft,
} from './repeatDraft';

interface RepeatBuilderProps {
  draft: RepeatDraft;
  onChange: (draft: RepeatDraft) => void;
  /** The first occurrence: what "on its day" and the month options read from. */
  due: ISODateString;
}

const PRESETS: { kind: RepeatKind; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { kind: 'none', label: 'Once', icon: 'remove-circle-outline' },
  { kind: 'daily', label: 'Daily', icon: 'sunny-outline' },
  { kind: 'weekdays', label: 'Weekdays', icon: 'briefcase-outline' },
  { kind: 'weekly', label: 'Weekly', icon: 'calendar-outline' },
  { kind: 'monthly', label: 'Monthly', icon: 'calendar-number-outline' },
  { kind: 'yearly', label: 'Yearly', icon: 'gift-outline' },
  { kind: 'custom', label: 'Custom…', icon: 'options-outline' },
];

const UNITS: { freq: RepeatDraft['freq']; one: string; many: string }[] = [
  { freq: 'day', one: 'day', many: 'days' },
  { freq: 'week', one: 'week', many: 'weeks' },
  { freq: 'month', one: 'month', many: 'months' },
  { freq: 'year', one: 'year', many: 'years' },
];

const WEEKDAYS = [
  { d: 1, label: 'Mon' },
  { d: 2, label: 'Tue' },
  { d: 3, label: 'Wed' },
  { d: 4, label: 'Thu' },
  { d: 5, label: 'Fri' },
  { d: 6, label: 'Sat' },
  { d: 0, label: 'Sun' },
];

/**
 * The form's repeat (migration 0067): the common presets as chips, and
 * "Custom…" for the rest: every N days, weeks, months or years; on chosen
 * weekdays, a date, the nth or last weekday, or the last day; counted from the
 * schedule or from when it's done; ending never, on a date, or after N times.
 * The line under it says the rule back in words.
 */
export function RepeatBuilder({ draft, onChange, due }: RepeatBuilderProps) {
  const theme = useTheme();
  const set = (patch: Partial<RepeatDraft>) => onChange({ ...draft, ...patch, kind: 'custom' });
  const rule = ruleFromDraft(draft, due);
  const unit = UNITS.find((u) => u.freq === draft.freq)!;

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {PRESETS.map((p) => (
          <Chip
            key={p.kind}
            label={p.label}
            icon={p.icon}
            selected={draft.kind === p.kind}
            onPress={() =>
              onChange(
                p.kind === 'custom'
                  ? // Custom starts from what's chosen, so a tweak keeps the rest.
                    {
                      ...(draft.kind === 'none' ? presetDraft('custom', due) : draft),
                      kind: 'custom',
                    }
                  : presetDraft(p.kind, due),
              )
            }
          />
        ))}
      </View>

      {draft.kind === 'custom' && (
        <View style={[styles.box, { borderColor: theme.colors.border }]}>
          <Row label="Every">
            <Stepper
              value={draft.every}
              min={1}
              max={99}
              onChange={(every) => set({ every })}
              label={draft.every === 1 ? unit.one : unit.many}
            />
            {UNITS.map((u) => (
              <Chip
                key={u.freq}
                label={draft.every === 1 ? u.one : u.many}
                selected={draft.freq === u.freq}
                onPress={() => set({ freq: u.freq })}
              />
            ))}
          </Row>

          {draft.freq === 'week' && !draft.fromDone && (
            <Row label="On">
              {WEEKDAYS.map((w) => (
                <Chip
                  key={w.d}
                  label={w.label}
                  selected={draft.weekdays.includes(w.d)}
                  onPress={() =>
                    set({
                      weekdays: draft.weekdays.includes(w.d)
                        ? draft.weekdays.filter((x) => x !== w.d)
                        : [...draft.weekdays, w.d],
                    })
                  }
                />
              ))}
            </Row>
          )}

          {(draft.freq === 'month' || draft.freq === 'year') && !draft.fromDone && (
            <Row label="On">
              {monthOnOptions(due).map((o) => (
                <Chip
                  key={o.id}
                  label={o.label}
                  selected={draft.monthOn === o.id}
                  onPress={() => set({ monthOn: o.id })}
                />
              ))}
            </Row>
          )}

          <Row label="Counted">
            <Chip
              label="On a schedule"
              selected={!draft.fromDone}
              onPress={() => set({ fromDone: false })}
            />
            <Chip
              label="From when it’s done"
              selected={draft.fromDone}
              onPress={() => set({ fromDone: true })}
            />
          </Row>

          <Row label="Ends">
            <Chip
              label="Never"
              selected={draft.ends === 'never'}
              onPress={() => set({ ends: 'never' })}
            />
            <Chip
              label="On a date"
              selected={draft.ends === 'until'}
              onPress={() => set({ ends: 'until' })}
            />
            <Chip
              label="After a number of times"
              selected={draft.ends === 'count'}
              onPress={() => set({ ends: 'count' })}
            />
          </Row>
          {draft.ends === 'until' && (
            <DatePicker
              value={draft.until}
              onChange={(until) => set({ until })}
              label="Last day it can fall on"
            />
          )}
          {draft.ends === 'count' && (
            <Stepper
              value={draft.count}
              min={1}
              max={999}
              onChange={(count) => set({ count })}
              label={draft.count === 1 ? 'time' : 'times'}
              showLabel
            />
          )}
        </View>
      )}

      {rule && (
        <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
          {ruleLabel(rule)}
        </Text>
      )}
    </View>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text variant="label" color="textMuted" style={styles.rowLabel}>
        {label}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function Stepper({
  value,
  min,
  max,
  onChange,
  label,
  showLabel = false,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  label: string;
  /** Say the unit beside the number, where no chip says it. */
  showLabel?: boolean;
}) {
  const theme = useTheme();
  const button = (icon: 'remove' | 'add', next: number, a11y: string) => (
    <Pressable
      onPress={() => onChange(Math.min(max, Math.max(min, next)))}
      disabled={next < min || next > max}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [
        styles.stepBtn,
        { borderColor: theme.colors.border },
        (next < min || next > max) && { opacity: 0.4 },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Ionicons name={icon} size={16} color={theme.colors.textSecondary} />
    </Pressable>
  );
  return (
    <View style={styles.stepper} accessible accessibilityLabel={`${value} ${label}`}>
      {button('remove', value - 1, 'One fewer')}
      <Text variant="bodyStrong" style={styles.stepValue}>
        {value}
      </Text>
      {button('add', value + 1, 'One more')}
      {showLabel && (
        <Text variant="body" color="textSecondary">
          {label}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  box: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { gap: spacing.xs },
  rowLabel: { marginBottom: spacing['2xs'] },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stepValue: { minWidth: 24, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
