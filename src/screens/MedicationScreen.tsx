import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { MedicationCalendar } from '@/features/medication/MedicationCalendar';
import { MedicationComposer } from '@/features/medication/MedicationComposer';
import { useCompletionFeedback } from '@/hooks/useCompletionFeedback';
import { useTheme } from '@/hooks/useTheme';
import {
  selectActiveMedications,
  selectRefillsNeeded,
  selectTodayLogs,
  selectTodayPendingDoses,
  useMedicationStore,
} from '@/store/medicationStore';
import type { Medication } from '@/types';

export function MedicationScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const meds = useMedicationStore(selectActiveMedications);
  const pending = useMedicationStore(selectTodayPendingDoses);
  const todayLogs = useMedicationStore(selectTodayLogs);
  const allLogs = useMedicationStore((s) => s.logs);
  const refillsNeeded = useMedicationStore(selectRefillsNeeded);
  const logDose = useMedicationStore((s) => s.logDose);
  const refill = useMedicationStore((s) => s.refill);
  const removeMed = useMedicationStore((s) => s.remove);
  const archiveMed = useMedicationStore((s) => s.archive);
  const { fire: fireFeedback } = useCompletionFeedback();

  const [composerOpen, setComposerOpen] = useState(false);
  const [editMed, setEditMed] = useState<Medication | null>(null);

  const takenCount = todayLogs.filter((l) => l.status === 'taken').length;

  const scheduled = useMemo(
    () =>
      meds.filter((m) => {
        const freq = m.frequency ?? (m.asNeeded ? 'asNeeded' : 'daily');
        return freq !== 'asNeeded';
      }),
    [meds],
  );
  const asNeeded = useMemo(
    () =>
      meds.filter((m) => {
        const freq = m.frequency ?? (m.asNeeded ? 'asNeeded' : 'daily');
        return freq === 'asNeeded';
      }),
    [meds],
  );

  function openAdd() {
    setEditMed(null);
    setComposerOpen(true);
  }

  function openEdit(med: Medication) {
    setEditMed(med);
    setComposerOpen(true);
  }

  function markTaken(medId: string, time: string) {
    logDose(medId, time, 'taken');
    fireFeedback('taskComplete');
  }

  function skip(medId: string, time: string) {
    logDose(medId, time, 'skipped');
  }

  function promptRefill(med: Medication) {
    const raw =
      Platform.OS === 'web'
        ? window.prompt(`How many ${med.name} pills did you pick up?`, '30')
        : null;
    if (raw == null) return;
    const qty = parseInt(raw, 10);
    if (Number.isFinite(qty) && qty > 0) refill(med.id, qty);
  }

  function confirmRemove(med: Medication) {
    Alert.alert(med.name, 'Archive this medication or delete it permanently?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Archive', onPress: () => archiveMed(med.id) },
      { text: 'Delete', style: 'destructive', onPress: () => removeMed(med.id) },
    ]);
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        {navigation.canGoBack() && (
          <IconButton
            icon="chevron-back"
            onPress={() => navigation.goBack()}
            accessibilityLabel="Go back"
          />
        )}
        <View style={styles.titles}>
          <Text variant="title">Medication</Text>
          <Text variant="caption" color="textMuted">
            {pending.length
              ? `${pending.length} left today`
              : takenCount
                ? 'All done for today'
                : 'A personal tracking tool'}
          </Text>
        </View>
        <Pressable
          onPress={openAdd}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
          accessibilityLabel="Add medication"
        >
          <Ionicons name="add" size={22} color={theme.colors.onPrimary} />
        </Pressable>
      </View>

      {meds.length === 0 ? (
        <>
          <EmptyState
            icon="medical-outline"
            title="No medications yet"
            message="Track what you take and when. LifeOS keeps a private log — always follow your prescriber."
            actionLabel="Add medication"
            onAction={openAdd}
          />
          <Text variant="caption" color="textFaint" style={styles.disclaimer}>
            This is a personal tracking tool, not medical advice.
          </Text>
        </>
      ) : (
        <>
          {refillsNeeded.length > 0 && (
            <View style={styles.section}>
              <Card padding={14} style={{ backgroundColor: theme.colors.warningSoft }}>
                <View style={styles.refillHeader}>
                  <Ionicons name="alert-circle-outline" size={18} color={theme.colors.warning} />
                  <Text variant="bodyStrong" style={{ color: theme.colors.warning }}>
                    Refill soon
                  </Text>
                </View>
                {refillsNeeded.map((m) => (
                  <View key={m.id} style={styles.refillRow}>
                    <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
                      {m.name} · {m.quantityRemaining} left
                    </Text>
                    <Pressable
                      onPress={() => promptRefill(m)}
                      style={[styles.logBtn, { borderColor: theme.colors.warning }]}
                    >
                      <Text
                        variant="caption"
                        style={{ color: theme.colors.warning, fontWeight: '600' }}
                      >
                        Refill
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </Card>
            </View>
          )}

          {pending.length > 0 && (
            <View style={styles.section}>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                Due today
              </Text>
              <Card padding={0}>
                {pending.map((p, i) => (
                  <View key={`${p.medication.id}-${p.time}`}>
                    {i > 0 && <Divider />}
                    <View style={styles.doseRow}>
                      <View
                        style={[styles.timeChip, { backgroundColor: theme.colors.accent + '18' }]}
                      >
                        <Text variant="caption" color="accentDeep">
                          {p.time}
                        </Text>
                      </View>
                      <View style={styles.doseText}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {p.medication.name}
                        </Text>
                        <Text variant="caption" color="textMuted" numberOfLines={1}>
                          {p.medication.dosage}
                          {p.medication.instructions ? ` · ${p.medication.instructions}` : ''}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => skip(p.medication.id, p.time)}
                        hitSlop={8}
                        accessibilityLabel={`Skip ${p.medication.name} at ${p.time}`}
                      >
                        <Text variant="caption" color="textMuted">
                          Skip
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => markTaken(p.medication.id, p.time)}
                        style={[styles.takenBtn, { backgroundColor: theme.colors.accent }]}
                        accessibilityLabel={`Mark ${p.medication.name} taken at ${p.time}`}
                      >
                        <Ionicons name="checkmark" size={16} color={theme.colors.onPrimary} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </Card>
            </View>
          )}

          {scheduled.length > 0 && (
            <View style={styles.section}>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                Scheduled · {scheduled.length}
              </Text>
              <View style={styles.list}>
                {scheduled.map((m) => (
                  <MedicationCard
                    key={m.id}
                    med={m}
                    onPress={() => openEdit(m)}
                    onLongPress={() => confirmRemove(m)}
                    onRefill={() => promptRefill(m)}
                  />
                ))}
              </View>
            </View>
          )}

          {asNeeded.length > 0 && (
            <View style={styles.section}>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                As-needed · {asNeeded.length}
              </Text>
              <View style={styles.list}>
                {asNeeded.map((m) => (
                  <MedicationCard
                    key={m.id}
                    med={m}
                    onPress={() => openEdit(m)}
                    onLongPress={() => confirmRemove(m)}
                    onRefill={() => promptRefill(m)}
                    onLog={() => {
                      logDose(m.id, 'as-needed', 'taken');
                      fireFeedback('taskComplete');
                    }}
                  />
                ))}
              </View>
            </View>
          )}

          {allLogs.length > 0 && (
            <View style={styles.section}>
              <Card padding={16}>
                <MedicationCalendar logs={allLogs} weeks={6} />
              </Card>
            </View>
          )}

          <Text variant="caption" color="textFaint" style={styles.disclaimer}>
            This is a personal tracking tool, not medical advice.
          </Text>
        </>
      )}

      <MedicationComposer
        visible={composerOpen}
        onClose={() => setComposerOpen(false)}
        medication={editMed}
      />
    </Screen>
  );
}

const WEEKDAY_SHORT: Record<number, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

/** Human-readable one-line summary of a medication's schedule. */
function scheduleSummary(med: Medication): string {
  const freq = med.frequency ?? (med.asNeeded ? 'asNeeded' : 'daily');
  if (freq === 'asNeeded') return 'As-needed';
  if (freq === 'daily') return 'Daily';
  if (freq === 'weekdays') {
    if (!med.weekdays || med.weekdays.length === 0) return 'No days set';
    // Show in Mon → Sun order for readability.
    const order = [1, 2, 3, 4, 5, 6, 0];
    return order
      .filter((d) => med.weekdays!.includes(d))
      .map((d) => WEEKDAY_SHORT[d])
      .join(' · ');
  }
  if (freq === 'interval') {
    const n = med.intervalDays ?? 0;
    if (n <= 0) return 'Every ? days';
    return n === 1 ? 'Every day' : n === 2 ? 'Every other day' : `Every ${n} days`;
  }
  return '';
}

function MedicationCard({
  med,
  onPress,
  onLongPress,
  onLog,
  onRefill,
}: {
  med: Medication;
  onPress: () => void;
  onLongPress: () => void;
  onLog?: () => void;
  onRefill?: () => void;
}) {
  const theme = useTheme();
  const showInventory = med.quantityRemaining != null;
  const low =
    showInventory && med.refillThreshold != null && med.quantityRemaining! <= med.refillThreshold;
  const inventoryColor = low ? theme.colors.warning : theme.colors.textMuted;
  return (
    <Card padding={0}>
      <View style={styles.medRow}>
        <Pressable
          style={styles.medContent}
          onPress={onPress}
          onLongPress={onLongPress}
          delayLongPress={400}
        >
          <Text variant="bodyStrong">{med.name}</Text>
          <Text variant="caption" color="textMuted">
            {med.dosage}
            {scheduleSummary(med) ? ` · ${scheduleSummary(med)}` : ''}
            {med.times.length > 0 ? ` · ${med.times.join(', ')}` : ''}
            {med.instructions ? ` · ${med.instructions}` : ''}
          </Text>
          {showInventory && (
            <View style={styles.inventoryRow}>
              <Ionicons name="cube-outline" size={12} color={inventoryColor} />
              <Text variant="caption" style={{ color: inventoryColor, fontWeight: '600' }}>
                {med.quantityRemaining} left{low ? ' — refill soon' : ''}
              </Text>
              {onRefill && (
                <Pressable onPress={onRefill} hitSlop={8}>
                  <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
                    · Refill
                  </Text>
                </Pressable>
              )}
            </View>
          )}
        </Pressable>
        {onLog && (
          <Pressable
            onPress={onLog}
            style={[styles.logBtn, { borderColor: theme.colors.border }]}
            accessibilityLabel={`Log ${med.name} taken`}
          >
            <Text variant="caption" color="accentDeep">
              Log
            </Text>
          </Pressable>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  titles: { flex: 1 },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { marginBottom: spacing.xl },
  sectionLabel: { marginBottom: spacing.sm, marginLeft: spacing.xs },
  list: { gap: spacing.sm },
  doseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  timeChip: {
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing['xs+'],
    borderRadius: radius.sm,
    minWidth: 56,
    alignItems: 'center',
  },
  doseText: { flex: 1, gap: spacing['2xs'] },
  takenBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: spacing.md,
  },
  medContent: {
    flex: 1,
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing['md+'],
    gap: spacing['2xs'],
  },
  logBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['xs+'],
    borderRadius: radius.full,
    borderWidth: 1,
  },
  disclaimer: {
    textAlign: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    fontStyle: 'italic',
  },
  refillHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    marginBottom: spacing['xs+'],
  },
  refillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingVertical: spacing['xs+'],
  },
  inventoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
});
