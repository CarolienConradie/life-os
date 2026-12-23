import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { EVENING_STATE_VARIABLES, MORNING_STATE_VARIABLES } from '@/constants/dailyState';
import { INTENTION_LIVED_OPTIONS } from '@/constants/mindset';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import {
  conflictFields,
  openConflicts,
  restorePatch,
  type SyncConflict,
  useConflictLog,
} from '@/services/conflictLog';
import type { SyncEntity } from '@/services/syncQueue';
import { currentUserId } from '@/store/currentUser';
import { stateKey, useDailyStateStore } from '@/store/dailyStateStore';
import { useHabitsStore } from '@/store/habitsStore';
import { selectMorningFor, useMorningStore } from '@/store/morningStore';
import { selectReflectionFor, useReflectionStore } from '@/store/reflectionStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { dayHeading } from '@/utils';

/**
 * What last-write-wins discarded, and the chance to take it back.
 *
 * The app has always resolved these races correctly and never mentioned them.
 * docs/sync.md is honest that "the winner's fields fully replace the loser's";
 * this is the screen that says so where the person who lost the text can see it.
 *
 * Deliberately not a notification or a blocking prompt. A conflict is rare, it
 * is already resolved by the time it is recorded, and the resolution is usually
 * the one the user wants: the newest edit. Interrupting the day to confirm
 * that would be worse than the problem. It lives next to Analytics, off the
 * daily loop, for the same reason Analytics does.
 */

interface Kind {
  label: string;
  /** The record as it stands here now, if this device has it. */
  find: (recordId: string) => object | undefined;
  restore: (recordId: string, patch: Record<string, unknown>) => Promise<void>;
}

/** Tolerates a slice that has not loaded yet: see `liveRecord`. */
const byId = <T extends { id: string }>(records: T[] | undefined, id: string) =>
  records?.find((r) => r.id === id);

const KINDS: Partial<Record<SyncEntity, Kind>> = {
  tasks: {
    label: 'Task',
    find: (id) => byId(useTasksStore.getState().tasks, id),
    restore: (id, patch) => useTasksStore.getState().update(id, patch),
  },
  habits: {
    label: 'Habit',
    find: (id) => byId(useHabitsStore.getState().habits, id),
    restore: (id, patch) => useHabitsStore.getState().update(id, patch),
  },
  routines: {
    label: 'Routine',
    find: (id) => byId(useRoutinesStore.getState().routines, id),
    restore: (id, patch) => useRoutinesStore.getState().update(id, patch),
  },
  // Kept one to a day: the record is a date, and the patch is the whole entry.
  morning: {
    label: 'Morning',
    find: (date) => selectMorningFor(date)(useMorningStore.getState()) ?? undefined,
    restore: (_date, entry) => useMorningStore.getState().restore(entry),
  },
  reflection: {
    label: 'Reflection',
    find: (date) => selectReflectionFor(date)(useReflectionStore.getState()) ?? undefined,
    restore: (_date, entry) => useReflectionStore.getState().restore(entry),
  },
  dailyState: {
    label: 'Check-in',
    find: (key) => useDailyStateStore.getState().entries.find((e) => stateKey(e) === key),
    restore: (_key, entry) => useDailyStateStore.getState().restore(entry),
  },
};

/** Field names as the interface says them, not as the schema spells them. */
const FIELD_LABEL: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  category: 'Category',
  priority: 'Priority',
  dueDate: 'Due date',
  dueTime: 'Due time',
  tags: 'Tags',
  estimateMinutes: 'Estimate',
  recurrence: 'Repeats',
  recurrenceRule: 'Repeats',
  reminders: 'Reminders',
  reminderEnabled: 'Reminder',
  notes: 'Notes',
  name: 'Name',
  steps: 'Steps',
  moves: 'Moves',
  schedule: 'Schedule',
  gratitudeList: 'Grateful for',
  affirmationsUsed: 'Affirmations',
  customAffirmations: 'Your own affirmations',
  dailyIntention: 'Intention',
  intentionLived: 'Lived by your intention',
  wentWell: 'What went well',
  challenged: 'What was difficult',
  learned: 'What you learned',
  ...Object.fromEntries(
    [...MORNING_STATE_VARIABLES, ...EVENING_STATE_VARIABLES].map((v) => [v.id, v.label]),
  ),
};

function fieldLabel(field: string): string {
  if (FIELD_LABEL[field]) return FIELD_LABEL[field];
  // Fall back to the field name made readable rather than printing camelCase at
  // someone: "sortIndex" → "Sort index".
  const spaced = field.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`);
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** A value as a short string. Never the raw object: this is a summary, not a log. */
function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '–';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '–';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** The answer as its button says it, for the one field that is a choice. */
function showField(field: string, value: unknown): string {
  const option = field === 'intentionLived' && INTENTION_LIVED_OPTIONS.find((o) => o.id === value);
  return option ? option.label : show(value);
}

/** When the two edits happened, in the user's own locale. */
function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'an unknown time';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * The name the record goes by, for the card's heading.
 *
 * Prefers the winner, in whichever form this device has it: the snapshot when
 * the race was lost here, the live record when another device published it.
 * Falls back to the losing edit, which at least names the right thing.
 */
function recordName(conflict: SyncConflict, live?: Record<string, unknown>): string {
  // A day's entry goes by its day: `2026-12-20`, or `2026-12-20#evening`.
  const [, date, slot] = /^(\d{4}-\d{2}-\d{2})(?:#(\w+))?$/.exec(conflict.recordId) ?? [];
  if (date) return slot ? `${dayHeading(date)}, ${slot}` : dayHeading(date);
  const row = conflict.winningRow ?? live ?? {};
  const title = row.title ?? row.name ?? conflict.losingPatch.title ?? conflict.losingPatch.name;
  return typeof title === 'string' && title.trim() ? title : 'Untitled';
}

/**
 * The record as it stands now, for a conflict that carries no snapshot.
 *
 * Every conflict another device published is one of these: the winner is the
 * live record, which this device can read for itself. Undefined when the record
 * has since been deleted, which the card handles by showing the losing version
 * alone: there is nothing left to compare it against.
 */
function liveRecord(conflict: SyncConflict): Record<string, unknown> | undefined {
  if (conflict.winningRow) return undefined;
  // A conflict can arrive from another device before this one has pulled the
  // records it refers to, and "no live record" is already a case the card
  // handles.
  return KINDS[conflict.entity]?.find(conflict.recordId) as Record<string, unknown> | undefined;
}

export function ConflictsScreen() {
  const theme = useTheme();
  const userId = currentUserId();
  const all = useConflictLog((s) => s.conflicts);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Read from the subscribed list, so a restore re-renders instead of leaving a stale card.
  const open = useMemo(() => openConflicts(all, userId), [all, userId]);

  const restore = useCallback(async (conflict: SyncConflict) => {
    setBusyId(conflict.id);
    try {
      const patch = restorePatch(conflict);
      // Back through the ordinary store path: optimistic, cached, and queued
      // for retry if the network is down, a restore is not a special kind of
      // write, it is the user choosing which edit is the latest one.
      await KINDS[conflict.entity]?.restore(conflict.recordId, patch);
      useConflictLog.getState().markRestored(conflict.id);
    } finally {
      setBusyId(null);
    }
  }, []);

  if (open.length === 0) {
    return (
      <Screen scroll padded>
        <Text variant="title" heading={1}>
          Overwritten edits
        </Text>
        <EmptyState
          icon="git-compare-outline"
          title="Nothing was overwritten"
          message="When an edit from another device lands on top of one of yours, the version that lost is kept here so you can put it back."
        />
      </Screen>
    );
  }

  return (
    <Screen scroll padded>
      <Text variant="title" heading={1}>
        Overwritten edits
      </Text>
      <Text variant="body" color="textMuted" style={styles.intro}>
        LifeOS keeps the most recent edit when the same thing is changed on two devices. These are
        the edits that lost. Nothing here is still waiting to sync. The newer version is already in
        place.
      </Text>

      {open.map((conflict) => {
        const live = liveRecord(conflict);
        const fields = conflictFields(conflict, live);
        const name = recordName(conflict, live);
        return (
          <Card key={conflict.id} style={styles.card}>
            <Text variant="label" color="textMuted">
              {KINDS[conflict.entity]?.label ?? conflict.entity}
              {conflict.shared ? ' · from another device' : ''}
            </Text>
            <Text variant="heading">{name}</Text>
            <Text variant="caption" color="textMuted" style={styles.times}>
              {conflict.shared ? 'The lost edit' : 'Your edit'}: {when(conflict.losingEditedAt)} ·
              Kept: {when(conflict.winningUpdatedAt)}
            </Text>

            <Divider />

            {fields.length === 0 ? (
              <Text variant="body" color="textMuted">
                The two versions ended up the same. Nothing was lost.
              </Text>
            ) : (
              fields.map((f) => (
                <View key={f.field} style={styles.field}>
                  <Text variant="label">{fieldLabel(f.field)}</Text>
                  <View style={styles.sides}>
                    <View style={[styles.side, { backgroundColor: theme.colors.backgroundDim }]}>
                      <Text variant="caption" color="textMuted">
                        {conflict.shared ? 'Lost' : 'Yours'}
                      </Text>
                      <Text variant="body">{showField(f.field, f.mine)}</Text>
                    </View>
                    <View style={[styles.side, { backgroundColor: theme.colors.backgroundDim }]}>
                      <Text variant="caption" color="textMuted">
                        Kept
                      </Text>
                      <Text variant="body">{showField(f.field, f.theirs)}</Text>
                    </View>
                  </View>
                </View>
              ))
            )}

            <View style={styles.actions}>
              <Button
                label={
                  busyId === conflict.id
                    ? 'Restoring…'
                    : conflict.shared
                      ? 'Restore the lost version'
                      : 'Restore mine'
                }
                variant="secondary"
                icon="arrow-undo-outline"
                disabled={busyId !== null}
                onPress={() => void restore(conflict)}
                accessibilityLabel={`Restore ${conflict.shared ? 'the lost' : 'your'} version of ${name}`}
              />
              <Button
                label="Keep what synced"
                variant="ghost"
                disabled={busyId !== null}
                onPress={() => useConflictLog.getState().dismiss(conflict.id)}
                accessibilityLabel={`Discard ${conflict.shared ? 'the lost' : 'your'} version of ${name}`}
              />
            </View>
          </Card>
        );
      })}

      <Text variant="caption" color="textMuted" style={styles.footnote}>
        Restoring writes your version again with the current time, so it becomes the most recent
        edit. If the other device is still editing the same thing, it can lose the next round too.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginTop: spacing.sm, marginBottom: spacing.lg },
  card: { gap: spacing.sm, marginBottom: spacing.lg },
  times: { marginBottom: spacing.xs },
  field: { gap: spacing.xs },
  sides: { flexDirection: 'row', gap: spacing.sm },
  side: { flex: 1, padding: spacing.sm, borderRadius: radius.sm, gap: spacing['2xs'] },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  footnote: { marginTop: spacing.md, marginBottom: spacing['2xl'] },
});
