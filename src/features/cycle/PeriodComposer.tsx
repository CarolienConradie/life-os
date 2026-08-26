import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DatePicker } from '@/components/DatePicker';
import { Input } from '@/components/Input';
import { ScaleSelector } from '@/components/ScaleSelector';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { FLOW_OPTIONS, SYMPTOM_OPTIONS } from '@/constants/cycle';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useCycleStore } from '@/store/cycleStore';
import type { FlowIntensity, PainArea, PeriodEntry } from '@/types';
import { addDays, formatDate, todayISO } from '@/utils';

const PAIN_AREAS: { id: PainArea; label: string }[] = [
  { id: 'abdomen', label: 'Abdomen' },
  { id: 'lowerBack', label: 'Lower back' },
  { id: 'headache', label: 'Headache' },
  { id: 'legs', label: 'Legs' },
  { id: 'breasts', label: 'Breasts' },
  { id: 'pelvis', label: 'Pelvis' },
];

const CRAMP_LEVELS = [1, 2, 3, 4, 5];

/** Two-week strip of dates anchored to today for quick start-date selection. */
function useWeekStripDates() {
  return useMemo(() => {
    const today = todayISO();
    // Show 14 days ending today; scroll horizontally on narrow screens.
    return Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  }, []);
}

interface PeriodComposerProps {
  visible: boolean;
  onClose: () => void;
  /** When provided, edits this entry instead of creating one. */
  entry?: PeriodEntry | null;
}

export function PeriodComposer({ visible, onClose, entry }: PeriodComposerProps) {
  const theme = useTheme();
  const add = useCycleStore((s) => s.add);
  const update = useCycleStore((s) => s.update);
  const editing = !!entry;
  const stripDates = useWeekStripDates();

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

  const physicalSymptoms = SYMPTOM_OPTIONS.filter((s) => s.group === 'physical');
  const feelingSymptoms = SYMPTOM_OPTIONS.filter((s) => s.group === 'feeling');

  return (
    <SheetOrModal
      visible={visible}
      onClose={onClose}
      title={editing ? 'Edit period' : 'Log period'}
      footer={<Button label={editing ? 'Save' : 'Log period'} onPress={onSubmit} />}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 560 }}
      >
        <View style={styles.form}>
          {/* Started date — week strip + calendar */}
          <Section title="Started">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.stripContent}
            >
              {stripDates.map((d) => {
                const isSelected = d === startDate;
                const isToday = d === todayISO();
                const dayLabel = new Date(`${d}T00:00:00`).toLocaleDateString(undefined, {
                  weekday: 'narrow',
                });
                const dayNum = new Date(`${d}T00:00:00`).getDate();
                return (
                  <Pressable
                    key={d}
                    onPress={() => setStartDate(d)}
                    accessibilityRole="button"
                    accessibilityLabel={`Started ${formatDate(d)}`}
                    style={[
                      styles.stripCell,
                      isSelected && { backgroundColor: theme.colors.accent },
                      !isSelected && isToday && { borderColor: theme.colors.accent },
                      { borderColor: isSelected ? theme.colors.accent : theme.colors.border },
                    ]}
                  >
                    <Text
                      variant="caption"
                      color={isSelected ? 'onPrimary' : 'textMuted'}
                      style={{ fontSize: 10 }}
                    >
                      {dayLabel}
                    </Text>
                    <Text variant="bodyStrong" color={isSelected ? 'onPrimary' : 'text'}>
                      {dayNum}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.datePickerRow}>
              <DatePicker
                value={startDate}
                onChange={(v) => v && setStartDate(v)}
                label="Pick a different date"
                allowClear={false}
              />
            </View>
          </Section>

          {/* Ended date */}
          <Section title="Ended">
            <View style={styles.chips}>
              <Chip label="Ongoing" selected={!endDate} onPress={() => setEndDate(undefined)} />
              <Chip
                label="Today"
                selected={endDate === todayISO()}
                onPress={() => setEndDate(todayISO())}
              />
              <Chip
                label="Yesterday"
                selected={endDate === addDays(todayISO(), -1)}
                onPress={() => setEndDate(addDays(todayISO(), -1))}
              />
            </View>
            <View style={styles.datePickerRow}>
              <DatePicker
                value={endDate}
                onChange={setEndDate}
                label="Pick an end date"
                allowClear={true}
              />
            </View>
          </Section>

          {/* Flow — visual density cards */}
          <Section title="Flow">
            <View style={styles.flowRow}>
              <FlowCard
                label="None"
                icon="close-outline"
                dropCount={0}
                selected={!flow}
                onPress={() => setFlow(undefined)}
              />
              {FLOW_OPTIONS.map((f) => (
                <FlowCard
                  key={f.id}
                  label={f.label}
                  icon="water"
                  dropCount={f.drops}
                  selected={flow === f.id}
                  onPress={() => setFlow(f.id)}
                />
              ))}
            </View>
          </Section>

          {/* Physical symptoms — icon chips */}
          <Section title="How you feel physically">
            <View style={styles.chips}>
              {physicalSymptoms.map((s) => (
                <Chip
                  key={s.id}
                  label={s.label}
                  icon={s.icon as keyof typeof Ionicons.glyphMap}
                  selected={symptoms.includes(s.id)}
                  onPress={() => toggleSymptom(s.id)}
                />
              ))}
            </View>
          </Section>

          {/* Feelings — icon chips */}
          <Section title="How you feel emotionally">
            <View style={styles.chips}>
              {feelingSymptoms.map((s) => (
                <Chip
                  key={s.id}
                  label={s.label}
                  icon={s.icon as keyof typeof Ionicons.glyphMap}
                  selected={symptoms.includes(s.id)}
                  onPress={() => toggleSymptom(s.id)}
                />
              ))}
            </View>
          </Section>

          {/* Cramps + pain areas */}
          <Section title="Cramp intensity (optional)">
            <View style={styles.chips}>
              <Chip
                label="—"
                selected={!crampIntensity}
                onPress={() => setCrampIntensity(undefined)}
              />
              {CRAMP_LEVELS.map((n) => (
                <Chip
                  key={n}
                  label={String(n)}
                  selected={crampIntensity === n}
                  onPress={() => setCrampIntensity(n)}
                />
              ))}
            </View>
          </Section>

          <Section title="Pain areas (optional)">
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
          </Section>

          <Section title="Sleep quality (optional)">
            <ScaleSelector
              value={sleepQuality ?? 0}
              onChange={setSleepQuality}
              min={1}
              max={10}
              label="Sleep quality"
            />
          </Section>

          <Section title="Energy (optional)">
            <ScaleSelector
              value={energy ?? 0}
              onChange={setEnergy}
              min={1}
              max={10}
              label="Energy"
            />
          </Section>

          <Section title="Mood (optional)">
            <ScaleSelector value={mood ?? 0} onChange={setMood} min={1} max={10} label="Mood" />
          </Section>

          <Section title="Medications (optional)">
            <Input
              placeholder="e.g. Ibuprofen, Paracetamol"
              value={medications}
              onChangeText={setMedications}
            />
          </Section>

          <Section title="Notes (optional)">
            <Input
              placeholder="Anything you want to remember"
              value={notes}
              onChangeText={setNotes}
              multiline
            />
          </Section>
        </View>
      </ScrollView>
    </SheetOrModal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="label" color="textMuted" style={styles.sectionLabel}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function FlowCard({
  label,
  icon,
  dropCount,
  selected,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  dropCount: number;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const accent = selected ? theme.colors.accent : theme.colors.border;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} flow`}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.flowCard,
        {
          borderColor: accent,
          backgroundColor: selected ? theme.colors.accentSoft : theme.colors.surface,
        },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={styles.flowDrops}>
        {dropCount === 0 ? (
          <Ionicons name={icon} size={20} color={theme.colors.textMuted} />
        ) : (
          Array.from({ length: dropCount }).map((_, i) => (
            <Ionicons
              key={i}
              name={icon}
              size={16}
              color={selected ? theme.colors.accentDeep : theme.colors.danger}
            />
          ))
        )}
      </View>
      <Text
        variant="caption"
        color={selected ? 'accentDeep' : 'textSecondary'}
        style={{ fontWeight: '600' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.xl, paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  section: { gap: spacing.sm },
  sectionLabel: { marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stripContent: { gap: spacing.sm, paddingVertical: spacing['2xs'] },
  stripCell: {
    width: 44,
    height: 60,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['2xs'],
  },
  datePickerRow: { marginTop: spacing.xs },
  flowRow: { flexDirection: 'row', gap: spacing.sm },
  flowCard: {
    flex: 1,
    minHeight: 76,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['xs+'],
    paddingHorizontal: spacing['xs+'],
  },
  flowDrops: {
    flexDirection: 'row',
    gap: spacing['2xs'],
    alignItems: 'center',
  },
});
