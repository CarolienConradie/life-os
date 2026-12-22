import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { safeEdges } from '@/components/safeEdges';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { formatClock } from '@/utils';

interface TimePickerProps {
  /** HH:mm, 24-hour. Undefined = no time set. */
  value?: string;
  onChange: (value: string | undefined) => void;
  label?: string;
  allowClear?: boolean;
}

/** Quick presets covering the common "remind me at…" times. */
const QUICK_TIMES = ['08:00', '09:00', '12:00', '17:00', '20:00'];

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A time-of-day picker built from scrollable hour/minute columns rather than the
 * native `datetimepicker`, which doesn't render on react-native-web (our primary
 * deploy target). Emits a validated HH:mm string, so — unlike the old free-text
 * field — it can never produce an unparseable time that silently drops the
 * reminder.
 */
export function TimePicker({
  value,
  onChange,
  label = 'Set a time',
  allowClear = true,
}: TimePickerProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  const buttonLabel = value ? formatClock(value) : label;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[
          styles.trigger,
          { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.border },
        ]}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Ionicons name="time-outline" size={16} color={theme.colors.textSecondary} />
        <Text variant="body" color={value ? 'text' : 'textMuted'} style={styles.triggerLabel}>
          {buttonLabel}
        </Text>
        {value && allowClear && (
          <Pressable
            accessibilityRole="button"
            onPress={(e) => {
              e.stopPropagation();
              onChange(undefined);
            }}
            hitSlop={8}
            accessibilityLabel="Clear time"
          >
            <Ionicons name="close" size={14} color={theme.colors.textFaint} />
          </Pressable>
        )}
      </Pressable>

      <TimePickerModal
        visible={open}
        value={value}
        onClose={() => setOpen(false)}
        onSelect={(v) => {
          onChange(v);
          setOpen(false);
        }}
        allowClear={allowClear}
      />
    </>
  );
}

function TimePickerModal({
  visible,
  value,
  onClose,
  onSelect,
  allowClear,
}: {
  visible: boolean;
  value?: string;
  onClose: () => void;
  onSelect: (value: string | undefined) => void;
  allowClear: boolean;
}) {
  const theme = useTheme();

  // Seed the columns from the current value, defaulting to 09:00.
  const [hour, setHour] = useState(() => {
    const h = value ? Number.parseInt(value.split(':')[0] ?? '9', 10) : 9;
    return Number.isNaN(h) ? 9 : h;
  });
  const [minute, setMinute] = useState(() => {
    const m = value ? Number.parseInt(value.split(':')[1] ?? '0', 10) : 0;
    return Number.isNaN(m) ? 0 : m;
  });

  const preview = useMemo(() => formatClock(`${pad(hour)}:${pad(minute)}`), [hour, minute]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* The close button is the named way out; the scrim is for pointers only. */}
      <Pressable
        focusable={false}
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={styles.backdrop}
        onPress={onClose}
      />
      <SafeAreaView edges={safeEdges('bottom')} style={styles.centerWrap} pointerEvents="box-none">
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <View style={styles.header}>
            <Text variant="heading">{preview}</Text>
            <IconButton
              icon="close"
              onPress={onClose}
              tone="soft"
              size={18}
              accessibilityLabel="Close"
            />
          </View>

          <View style={styles.quickRow}>
            {QUICK_TIMES.map((t) => (
              <Pressable
                accessibilityRole="button"
                key={t}
                onPress={() => onSelect(t)}
                style={[styles.quickChip, { borderColor: theme.colors.border }]}
              >
                <Text variant="caption" color="textSecondary">
                  {formatClock(t)}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.columns}>
            <Column data={HOURS} selected={hour} onSelect={setHour} format={pad} caption="Hour" />
            <Column
              data={MINUTES}
              selected={minute}
              onSelect={setMinute}
              format={pad}
              caption="Minute"
            />
          </View>

          <Button label="Set time" onPress={() => onSelect(`${pad(hour)}:${pad(minute)}`)} />
          {allowClear && (
            <Button
              label="No time"
              variant="ghost"
              onPress={() => onSelect(undefined)}
              style={styles.clearBtn}
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function Column({
  data,
  selected,
  onSelect,
  format,
  caption,
}: {
  data: number[];
  selected: number;
  onSelect: (v: number) => void;
  format: (v: number) => string;
  caption: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.column}>
      <Text variant="caption" color="textMuted" style={styles.columnCaption}>
        {caption}
      </Text>
      <ScrollView
        style={styles.columnScroll}
        showsVerticalScrollIndicator={false}
        accessibilityRole="radiogroup"
        accessibilityLabel={caption}
      >
        {data.map((v) => {
          const active = v === selected;
          return (
            <Pressable
              accessibilityRole="radio"
              key={v}
              onPress={() => onSelect(v)}
              accessibilityState={{ checked: active }}
              aria-checked={active}
              style={[styles.option, active && { backgroundColor: theme.colors.accent }]}
            >
              <Text variant="body" color={active ? 'onPrimary' : 'text'}>
                {format(v)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignSelf: 'flex-start',
  },
  triggerLabel: { flexShrink: 1 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,18,15,0.4)' },
  centerWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  sheet: {
    width: '100%',
    maxWidth: 340,
    borderRadius: radius['2xl'],
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.xl,
    gap: spacing.md,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  quickChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['xs+'],
    borderRadius: radius.full,
    borderWidth: 1,
  },
  columns: { flexDirection: 'row', gap: spacing.md },
  column: { flex: 1, gap: spacing['xs+'] },
  columnCaption: { textAlign: 'center' },
  columnScroll: { maxHeight: 200 },
  option: { paddingVertical: spacing['sm+'], alignItems: 'center', borderRadius: radius.md },
  clearBtn: { marginTop: -4 },
});
