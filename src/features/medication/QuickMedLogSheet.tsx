import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { SheetOrModal } from '@/components/SheetOrModal';
import { useTheme } from '@/hooks/useTheme';
import {
  useMedicationStore,
  selectActiveMedications,
  selectTodayPendingDoses,
} from '@/store/medicationStore';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';

interface QuickMedLogSheetProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * A compact "which med? mark taken" sheet — one tap to log, without leaving
 * the Today screen. Shows today's scheduled doses first, then as-needed meds.
 */
export function QuickMedLogSheet({ visible, onClose }: QuickMedLogSheetProps) {
  const theme = useTheme();
  const meds = useMedicationStore(selectActiveMedications);
  const pending = useMedicationStore(selectTodayPendingDoses);
  const logDose = useMedicationStore((s) => s.logDose);
  const { fire } = useCompletionFeedback();

  const asNeeded = meds.filter((m) => {
    const freq = m.frequency ?? (m.asNeeded ? 'asNeeded' : 'daily');
    return freq === 'asNeeded';
  });

  function markTaken(medId: string, time: string) {
    logDose(medId, time, 'taken');
    fire('taskComplete');
  }

  return (
    <SheetOrModal visible={visible} onClose={onClose} title="Log medication">
      <View style={styles.body}>
        {pending.length === 0 && asNeeded.length === 0 ? (
          <Text variant="body" color="textMuted" style={{ paddingVertical: 12 }}>
            Nothing to log — you're all set for now.
          </Text>
        ) : (
          <>
            {pending.length > 0 && (
              <View style={styles.section}>
                <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                  Due today
                </Text>
                <Card padding={0}>
                  {pending.map((p, i) => (
                    <Pressable
                      key={`${p.medication.id}-${p.time}`}
                      onPress={() => {
                        markTaken(p.medication.id, p.time);
                        if (pending.length === 1 && asNeeded.length === 0) onClose();
                      }}
                      style={[
                        styles.row,
                        i > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.borderSoft },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Log ${p.medication.name} at ${p.time} as taken`}
                    >
                      <View
                        style={[
                          styles.time,
                          { backgroundColor: theme.colors.accent + '18' },
                        ]}
                      >
                        <Text variant="caption" color="accentDeep">
                          {p.time}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {p.medication.name}
                        </Text>
                        <Text variant="caption" color="textMuted" numberOfLines={1}>
                          {p.medication.dosage}
                        </Text>
                      </View>
                      <View style={[styles.check, { backgroundColor: theme.colors.accent }]}>
                        <Ionicons
                          name="checkmark"
                          size={16}
                          color={theme.colors.onPrimary}
                        />
                      </View>
                    </Pressable>
                  ))}
                </Card>
              </View>
            )}
            {asNeeded.length > 0 && (
              <View style={styles.section}>
                <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                  As-needed
                </Text>
                <Card padding={0}>
                  {asNeeded.map((m, i) => (
                    <Pressable
                      key={m.id}
                      onPress={() => markTaken(m.id, 'as-needed')}
                      style={[
                        styles.row,
                        i > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.borderSoft },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Log ${m.name} as taken`}
                    >
                      <View style={[styles.time, { backgroundColor: theme.colors.backgroundDim }]}>
                        <Ionicons
                          name="medical-outline"
                          size={16}
                          color={theme.colors.textMuted}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {m.name}
                        </Text>
                        <Text variant="caption" color="textMuted" numberOfLines={1}>
                          {m.dosage}
                        </Text>
                      </View>
                      <View style={[styles.check, { backgroundColor: theme.colors.accent }]}>
                        <Ionicons
                          name="checkmark"
                          size={16}
                          color={theme.colors.onPrimary}
                        />
                      </View>
                    </Pressable>
                  ))}
                </Card>
              </View>
            )}
          </>
        )}
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 20, gap: 16 },
  section: { gap: 8 },
  sectionLabel: { marginLeft: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  time: {
    minWidth: 56,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
