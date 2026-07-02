import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Text } from '@/components/Text';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { useTheme } from '@/hooks/useTheme';
import { useMedicationStore } from '@/store/medicationStore';
import type { Medication } from '@/types';

interface MedicationComposerProps {
  visible: boolean;
  onClose: () => void;
  medication?: Medication | null;
}

const QUICK_TIMES = ['07:00', '08:00', '12:00', '18:00', '20:00', '22:00'];

export function MedicationComposer({ visible, onClose, medication }: MedicationComposerProps) {
  const theme = useTheme();
  const add = useMedicationStore((s) => s.add);
  const update = useMedicationStore((s) => s.update);
  const editing = !!medication;

  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [instructions, setInstructions] = useState('');
  const [asNeeded, setAsNeeded] = useState(false);
  const [times, setTimes] = useState<string[]>([]);
  const [customTime, setCustomTime] = useState('');

  useEffect(() => {
    if (!visible) return;
    setName(medication?.name ?? '');
    setDosage(medication?.dosage ?? '');
    setInstructions(medication?.instructions ?? '');
    setAsNeeded(medication?.asNeeded ?? false);
    setTimes(medication?.times ?? []);
    setCustomTime('');
  }, [visible, medication]);

  function toggleTime(t: string) {
    setTimes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t].sort()));
  }

  function addCustomTime() {
    const trimmed = customTime.trim();
    if (!/^\d{1,2}:\d{2}$/.test(trimmed)) return;
    if (!times.includes(trimmed)) setTimes([...times, trimmed].sort());
    setCustomTime('');
  }

  function save() {
    if (!name.trim() || !dosage.trim()) return;
    if (!asNeeded && times.length === 0) return;
    const payload = {
      name: name.trim(),
      dosage: dosage.trim(),
      instructions: instructions.trim() || undefined,
      times: asNeeded ? [] : times,
      asNeeded,
    };
    if (editing && medication) {
      update(medication.id, payload);
    } else {
      add(payload);
    }
    onClose();
  }

  const canSave = !!name.trim() && !!dosage.trim() && (asNeeded || times.length > 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <View style={styles.header}>
            <Text variant="heading">{editing ? 'Edit medication' : 'Add medication'}</Text>
            <IconButton icon="close" onPress={onClose} />
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">As-needed only</Text>
                <Text variant="caption" color="textMuted">
                  No fixed schedule — log when taken
                </Text>
              </View>
              <Switch
                value={asNeeded}
                onValueChange={setAsNeeded}
                trackColor={{ true: theme.colors.accent, false: theme.colors.border }}
                thumbColor={theme.colors.surface}
              />
            </View>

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

          <View style={styles.footer}>
            <Button
              label={editing ? 'Save' : 'Add medication'}
              onPress={save}
              disabled={!canSave}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,18,15,0.35)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 8,
  },
  handle: { width: 44, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
  },
  content: { paddingHorizontal: 20, paddingBottom: 24, gap: 12 },
  sectionLabel: { marginTop: 12, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  customTimeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
});
