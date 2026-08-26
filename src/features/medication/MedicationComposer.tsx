import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Input } from '@/components/Input';
import { SegmentedControl } from '@/components/SegmentedControl';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useMedicationStore } from '@/store/medicationStore';
import type { Medication, MedicationFrequency } from '@/types';
import { todayISO } from '@/utils';

interface MedicationComposerProps {
  visible: boolean;
  onClose: () => void;
  medication?: Medication | null;
}

const QUICK_TIMES = ['07:00', '08:00', '12:00', '18:00', '20:00', '22:00'];

const WEEKDAYS: { day: number; short: string }[] = [
  { day: 1, short: 'Mon' },
  { day: 2, short: 'Tue' },
  { day: 3, short: 'Wed' },
  { day: 4, short: 'Thu' },
  { day: 5, short: 'Fri' },
  { day: 6, short: 'Sat' },
  { day: 0, short: 'Sun' },
];

const FREQUENCY_SEGMENTS: { value: MedicationFrequency; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Days' },
  { value: 'interval', label: 'Every N' },
  { value: 'asNeeded', label: 'As-needed' },
];

export function MedicationComposer({ visible, onClose, medication }: MedicationComposerProps) {
  const add = useMedicationStore((s) => s.add);
  const update = useMedicationStore((s) => s.update);
  const editing = !!medication;

  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [instructions, setInstructions] = useState('');
  const [frequency, setFrequency] = useState<MedicationFrequency>('daily');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [intervalDays, setIntervalDays] = useState<number>(2);
  const [times, setTimes] = useState<string[]>([]);
  const [customTime, setCustomTime] = useState('');
  const [trackInventory, setTrackInventory] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [threshold, setThreshold] = useState('');

  useEffect(() => {
    if (!visible) return;
    setName(medication?.name ?? '');
    setDosage(medication?.dosage ?? '');
    setInstructions(medication?.instructions ?? '');
    // Derive frequency: prefer the stored value, fall back to legacy asNeeded, then daily.
    const derived: MedicationFrequency =
      medication?.frequency ?? (medication?.asNeeded ? 'asNeeded' : 'daily');
    setFrequency(derived);
    setWeekdays(medication?.weekdays ?? [1, 2, 3, 4, 5]);
    setIntervalDays(medication?.intervalDays ?? 2);
    setTimes(medication?.times ?? []);
    setCustomTime('');
    setTrackInventory(medication?.quantityRemaining != null);
    setQuantity(medication?.quantityRemaining != null ? String(medication.quantityRemaining) : '');
    setThreshold(medication?.refillThreshold != null ? String(medication.refillThreshold) : '');
  }, [visible, medication]);

  function toggleTime(t: string) {
    setTimes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t].sort()));
  }

  function toggleWeekday(day: number) {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  }

  function addCustomTime() {
    const trimmed = customTime.trim();
    if (!/^\d{1,2}:\d{2}$/.test(trimmed)) return;
    if (!times.includes(trimmed)) setTimes([...times, trimmed].sort());
    setCustomTime('');
  }

  const asNeeded = frequency === 'asNeeded';
  const hasEnoughDays = frequency !== 'weekdays' || weekdays.length > 0;
  const hasValidInterval = frequency !== 'interval' || (intervalDays >= 1 && intervalDays <= 30);

  const canSave = !!name.trim() && hasEnoughDays && hasValidInterval;

  function save() {
    if (!canSave) return;
    const payload = {
      name: name.trim(),
      dosage: dosage.trim() || undefined,
      instructions: instructions.trim() || undefined,
      times: asNeeded ? [] : times,
      frequency,
      weekdays: frequency === 'weekdays' ? weekdays : undefined,
      intervalDays: frequency === 'interval' ? intervalDays : undefined,
      intervalStartDate:
        frequency === 'interval' ? (medication?.intervalStartDate ?? todayISO()) : undefined,
      quantityRemaining: trackInventory && quantity ? parseInt(quantity, 10) : undefined,
      refillThreshold: trackInventory && threshold ? parseInt(threshold, 10) : undefined,
    };
    onClose();
    if (editing && medication) {
      update(medication.id, payload);
    } else {
      add(payload);
    }
  }

  return (
    <SheetOrModal
      visible={visible}
      onClose={onClose}
      title={editing ? 'Edit medication' : 'Add medication'}
      footer={
        <Button label={editing ? 'Save' : 'Add medication'} onPress={save} disabled={!canSave} />
      }
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 560 }}
      >
        <Input
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Vitamin D"
          autoFocus
        />
        <Input
          label="Dosage"
          value={dosage}
          onChangeText={setDosage}
          placeholder="e.g. 1000 IU · 500 mg"
        />
        <Input
          label="Instructions"
          value={instructions}
          onChangeText={setInstructions}
          placeholder="With food · Optional"
        />

        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          Schedule
        </Text>
        <SegmentedControl<MedicationFrequency>
          value={frequency}
          onChange={setFrequency}
          segments={FREQUENCY_SEGMENTS}
        />
        <Text variant="caption" color="textFaint" style={styles.hint}>
          {frequency === 'daily' && 'Take every day at the times below.'}
          {frequency === 'weekdays' && 'Take on the selected days of the week.'}
          {frequency === 'interval' &&
            `Take every ${intervalDays} day${intervalDays === 1 ? '' : 's'}, starting today.`}
          {frequency === 'asNeeded' && 'No fixed schedule — log doses when you take them.'}
        </Text>

        {frequency === 'weekdays' && (
          <>
            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Days of the week
            </Text>
            <View style={styles.chipRow}>
              {WEEKDAYS.map(({ day, short }) => (
                <Chip
                  key={day}
                  label={short}
                  selected={weekdays.includes(day)}
                  onPress={() => toggleWeekday(day)}
                />
              ))}
            </View>
          </>
        )}

        {frequency === 'interval' && (
          <>
            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Repeat every
            </Text>
            <View style={styles.intervalRow}>
              <View style={{ flex: 1 }}>
                <Input
                  value={String(intervalDays)}
                  onChangeText={(v) => {
                    const n = parseInt(v, 10);
                    if (!Number.isNaN(n)) setIntervalDays(Math.max(1, Math.min(30, n)));
                    else if (v === '') setIntervalDays(1);
                  }}
                  keyboardType="number-pad"
                />
              </View>
              <Text variant="body" color="textMuted">
                {intervalDays === 1 ? 'day' : 'days'}
              </Text>
            </View>
          </>
        )}

        <Text variant="label" color="textMuted" style={styles.sectionLabel}>
          Inventory
        </Text>
        <View style={styles.chipRow}>
          <Chip
            label={trackInventory ? 'Tracking pills' : 'Track pill count'}
            selected={trackInventory}
            onPress={() => setTrackInventory((v) => !v)}
          />
        </View>
        {trackInventory && (
          <View style={styles.intervalRow}>
            <View style={{ flex: 1 }}>
              <Input
                label="Current"
                value={quantity}
                onChangeText={(v) => setQuantity(v.replace(/[^0-9]/g, ''))}
                placeholder="30"
                keyboardType="number-pad"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Refill at"
                value={threshold}
                onChangeText={(v) => setThreshold(v.replace(/[^0-9]/g, ''))}
                placeholder="5"
                keyboardType="number-pad"
              />
            </View>
          </View>
        )}

        {!asNeeded && (
          <>
            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Times of day
            </Text>
            <View style={styles.chipRow}>
              {QUICK_TIMES.map((t) => (
                <Chip
                  key={t}
                  label={t}
                  selected={times.includes(t)}
                  onPress={() => toggleTime(t)}
                />
              ))}
            </View>
            {times.filter((t) => !QUICK_TIMES.includes(t)).length > 0 && (
              <View style={styles.chipRow}>
                {times
                  .filter((t) => !QUICK_TIMES.includes(t))
                  .map((t) => (
                    <Chip key={t} label={t} selected onPress={() => toggleTime(t)} />
                  ))}
              </View>
            )}
            <View style={styles.customTimeRow}>
              <View style={{ flex: 1 }}>
                <Input
                  value={customTime}
                  onChangeText={setCustomTime}
                  placeholder="Add time (HH:mm)"
                  keyboardType="numbers-and-punctuation"
                />
              </View>
              <Button
                label="Add"
                onPress={addCustomTime}
                disabled={!/^\d{1,2}:\d{2}$/.test(customTime.trim())}
                variant="ghost"
              />
            </View>
          </>
        )}
      </ScrollView>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
  sectionLabel: { marginTop: spacing.md, marginBottom: spacing['xs+'] },
  hint: { marginTop: -4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  customTimeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  intervalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
