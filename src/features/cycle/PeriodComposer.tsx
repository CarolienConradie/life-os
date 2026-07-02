import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { ScaleSelector } from '@/components/ScaleSelector';
import { useTheme } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { useCycleStore } from '@/store/cycleStore';
import { FLOW_OPTIONS, SYMPTOM_OPTIONS } from '@/constants/cycle';
import { addDays, formatDate, todayISO } from '@/utils';
import type { FlowIntensity, PainArea, PeriodEntry } from '@/types';

const PAIN_AREAS: { id: PainArea; label: string }[] = [
  { id: 'abdomen', label: 'Abdomen' },
  { id: 'lowerBack', label: 'Lower back' },
  { id: 'headache', label: 'Headache' },
  { id: 'legs', label: 'Legs' },
  { id: 'breasts', label: 'Breasts' },
  { id: 'pelvis', label: 'Pelvis' },
];

const CRAMP_LEVELS = [1, 2, 3, 4, 5];

interface PeriodComposerProps {
  visible: boolean;
  onClose: () => void;
  /** When provided, edits this entry instead of creating one. */
  entry?: PeriodEntry | null;
}

/** Relative-day chips (Today … 6 days ago) — no date-picker dependency. */
function relativeDayOptions(): { label: string; value: string }[] {
  const today = todayISO();
  return Array.from({ length: 7 }, (_, i) => ({
    label: i === 0 ? 'Today' : i === 1 ? 'Yesterday' : formatDate(addDays(today, -i)),
    value: addDays(today, -i),
  }));
}

export function PeriodComposer({ visible, onClose, entry }: PeriodComposerProps) {
  const theme = useTheme();
  const { isWide } = useResponsive();
  const add = useCycleStore((s) => s.add);
  const update = useCycleStore((s) => s.update);
  const editing = !!entry;
  const dayOptions = useMemo(relativeDayOptions, []);

  const [startDate, setStartDate] = useState<string>(todayISO());
  const [endDate, setEndDate] = useState<string | undefined>(undefined);
  const [flow, setFlow] = useState<FlowIntensity | undefined>(undefined);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [crampIntensity, setCrampIntensity] = useState<number | undefined>(undefined);
  const [painAreas, setPainAreas] = useState<PainArea[]>([]);
  const [sleepQuality, setSleepQuality] = useState<number | undefined>(undefined);
  const [energy, setEnergy] = useState<number | undefined>(undefined);
  const [mood, setMood] = useState<number | undefined>(undefined);
  const [medications, setMedications] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!visible) return;
    setStartDate(entry?.startDate ?? todayISO());
    setEndDate(entry?.endDate ?? undefined);
    setFlow(entry?.flow);
    setSymptoms(entry?.symptoms ?? []);
    setCrampIntensity(entry?.crampIntensity);
    setPainAreas(entry?.painAreas ?? []);
    setSleepQuality(entry?.sleepQuality);
    setEnergy(entry?.energy);
    setMood(entry?.mood);
    setMedications(entry?.medications?.join(', ') ?? '');
    setNotes(entry?.notes ?? '');
  }, [visible, entry]);

  function toggleSymptom(id: string) {
    setSymptoms((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  function togglePainArea(id: PainArea) {
    setPainAreas((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function onSubmit() {
    // Keep end on/after start.
    const cleanEnd = endDate && endDate >= startDate ? endDate : undefined;
    const meds = medications
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    const payload = {
      startDate,
      flow: flow ?? undefined,
      symptoms,
      crampIntensity,
      painAreas: painAreas.length > 0 ? painAreas : undefined,
      sleepQuality,
      energy,
      mood,
      medications: meds.length > 0 ? meds : undefined,
      notes: notes.trim() || undefined,
    };
    if (editing && entry) {
      await update(entry.id, { ...payload, endDate: cleanEnd ?? null });
    } else {
      await add({ ...payload, endDate: cleanEnd });
    }
    onClose();
  }

  const form = (
    <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View style={styles.form}>
        <Field label="Started">
          <View style={styles.chips}>
            {dayOptions.map((o) => (
              <Chip key={o.value} label={o.label} selected={startDate === o.value} onPress={() => setStartDate(o.value)} />
            ))}
          </View>
        </Field>

        <Field label="Ended">
          <View style={styles.chips}>
            <Chip label="Ongoing" selected={!endDate} onPress={() => setEndDate(undefined)} />
            {dayOptions
              .filter((o) => o.value >= startDate)
              .map((o) => (
                <Chip key={o.value} label={o.label} selected={endDate === o.value} onPress={() => setEndDate(o.value)} />
              ))}
          </View>
        </Field>

        <Field label="Flow (optional)">
          <View style={styles.chips}>
            <Chip label="—" selected={!flow} onPress={() => setFlow(undefined)} />
            {FLOW_OPTIONS.map((f) => (
              <Chip key={f.id} label={f.label} selected={flow === f.id} onPress={() => setFlow(f.id)} />
            ))}
          </View>
        </Field>

        <Field label="Symptoms (optional)">
          <View style={styles.chips}>
            {SYMPTOM_OPTIONS.map((sym) => (
              <Chip key={sym.id} label={sym.label} selected={symptoms.includes(sym.id)} onPress={() => toggleSymptom(sym.id)} />
            ))}
          </View>
        </Field>

        <Field label="Cramp intensity (optional)">
          <View style={styles.chips}>
            <Chip label="—" selected={!crampIntensity} onPress={() => setCrampIntensity(undefined)} />
            {CRAMP_LEVELS.map((n) => (
              <Chip
                key={n}
                label={String(n)}
                selected={crampIntensity === n}
                onPress={() => setCrampIntensity(n)}
              />
            ))}
          </View>
        </Field>

        <Field label="Pain areas (optional)">
          <View style={styles.chips}>
            {PAIN_AREAS.map((p) => (
              <Chip
                key={p.id}
                label={p.label}
                selected={painAreas.includes(p.id)}
                onPress={() => togglePainArea(p.id)}
              />
            ))}
          </View>
        </Field>

        <Field label="Sleep quality (optional)">
          <ScaleSelector value={sleepQuality ?? 0} onChange={setSleepQuality} min={1} max={10} label="Sleep quality" />
        </Field>

        <Field label="Energy (optional)">
          <ScaleSelector value={energy ?? 0} onChange={setEnergy} min={1} max={10} label="Energy" />
        </Field>

        <Field label="Mood (optional)">
          <ScaleSelector value={mood ?? 0} onChange={setMood} min={1} max={10} label="Mood" />
        </Field>

        <Field label="Medications (optional)">
          <Input
            placeholder="e.g. Ibuprofen, Paracetamol"
            value={medications}
            onChangeText={setMedications}
          />
        </Field>

        <Field label="Notes (optional)">
          <Input placeholder="Anything you want to remember" value={notes} onChangeText={setNotes} multiline />
        </Field>

        <Button label={editing ? 'Save' : 'Log period'} onPress={onSubmit} style={styles.submit} />
      </View>
    </ScrollView>
  );

  if (isWide) {
    // Desktop: centered modal
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={styles.centerBackdrop} onPress={onClose}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.centerModal,
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, ...(theme.shadow.lg as object) },
            ]}
          >
            <View style={styles.header}>
              <Text variant="heading">{editing ? 'Edit period' : 'Log period'}</Text>
              <IconButton icon="close" tone="soft" size={18} onPress={onClose} />
            </View>
            {form}
          </Pressable>
        </Pressable>
      </Modal>
    );
  }

  // Mobile: bottom sheet
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text variant="heading">{editing ? 'Edit period' : 'Log period'}</Text>
            <IconButton icon="close" tone="soft" size={18} onPress={onClose} />
          </View>
          {form}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View>
      <Text variant="label" color="textMuted" style={styles.fieldLabel}>
        {label}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,18,15,0.35)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
  },
  centerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,18,15,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  centerModal: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '88%',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 20,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#0000001A', marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  form: { gap: 18, paddingBottom: 12 },
  fieldLabel: { marginBottom: 8, marginLeft: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  submit: { marginTop: 8 },
});
