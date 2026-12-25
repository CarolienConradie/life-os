import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { catchUpWithUndo, planCatchUp } from '@/features/tasks/catchUp';
import { useTheme } from '@/hooks/useTheme';
import { selectDayClosed, useAppDayStore } from '@/store/appDayStore';
import { selectStateFor, useDailyStateStore } from '@/store/dailyStateStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { selectRitualSkipped, useRitualSkipStore } from '@/store/ritualSkipStore';
import { selectOverdue, useTasksStore } from '@/store/tasksStore';
import { useTimeOfDay } from '@/store/todayStore';
import type { SkippableRitual } from '@/types';
import { addDays } from '@/utils';

interface AlertBarProps {
  today: string;
  onViewTasks: () => void;
  /** Opens the morning **check-in**: the 30-second one, not the mindset
   *  practice. The practice is never prompted; see `StateCheckInScreen`. */
  onViewMorning: () => void;
  /** Opens the evening check-in, likewise. */
  onViewReflection: () => void;
  /** Opens the mood check-in. */
  onViewCheckIn: () => void;
  onSkipRitual: (kind: SkippableRitual, date: string) => void;
  /** Undo a skip so the ritual becomes reachable again the same day. */
  onUnskipRitual: (kind: SkippableRitual, date: string) => void;
  /** Open the evening check-in for a past day: the one that asks about the day
   *  as a whole, which is what a day being filled in after the fact needs. */
  onViewDay: (date: string) => void;
  /** Record that a past day had nothing more to log. */
  onCloseDay: (date: string) => void;
}

/** The hour the midday window opens, and how far before it a reading still
 *  counts as having answered it. */
const MIDDAY_FROM = 11;
const MIDDAY_GRACE_HOURS = 0.5;

/** Local hour-of-day, fractional, from an ISO timestamp. */
function hourOf(iso: string): number {
  const d = new Date(iso);
  return d.getHours() + d.getMinutes() / 60;
}

interface Alert {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: string;
  title: string;
  subtitle: string;
  viewLabel: string;
  onView: () => void;
  dismissLabel: string;
  onDismiss: () => void;
  /** A recovery row rather than a prompt: quieter, and dismissible for the day
   *  without recording anything (the skip is already recorded). */
  muted?: boolean;
  /**
   * Spell the second action out instead of drawing it as a ✕.
   *
   * The ✕ reads as "clear this row", which is true of every other alert here:
   * `Skip` records a ritual skip, but it is also a decision about a prompt the
   * person is looking at. "Nothing to log" is a statement about a day that is
   * already over, and an unlabelled ✕ would have people writing a record of
   * yesterday while meaning to tidy the bar.
   */
  spellOutDismiss?: boolean;
}

/**
 * Slim notification bar for the dashboard.
 *
 * Renders the task alert and the ritual alert as **independent** slots. They
 * used to share one if/else chain, which meant a single overdue task hid the
 * "Start your morning" prompt for the whole day, and because the task
 * dismissal resets daily, a long-overdue task suppressed the ritual prompt
 * every single day. The two are unrelated concerns and neither should be able
 * to mask the other.
 *
 * A skipped ritual leaves a quiet "changed your mind?" row rather than
 * vanishing, so a mistapped Skip is recoverable within the day.
 */
export function AlertBar({
  today,
  onViewTasks,
  onViewMorning,
  onViewReflection,
  onViewCheckIn,
  onSkipRitual,
  onUnskipRitual,
  onViewDay,
  onCloseDay,
}: AlertBarProps) {
  const theme = useTheme();
  const [tasksDismissedFor, setTasksDismissedFor] = useState<string | null>(null);
  const [ritualDismissedFor, setRitualDismissedFor] = useState<string | null>(null);
  // Its own dismissal rather than the ritual one. Sharing it would let a
  // mistapped Skip on this morning's check-in also hide yesterday's row, and
  // this file's whole shape exists because one slot must not mask another.
  const [yesterdayDismissedFor, setYesterdayDismissedFor] = useState<string | null>(null);
  useEffect(() => {
    setTasksDismissedFor(null);
    setRitualDismissedFor(null);
    setYesterdayDismissedFor(null);
  }, [today]);

  const overdue = useTasksStore(selectOverdue);
  const overdueCount = overdue.length;
  // "Done" means the *check-in* is recorded, not that anything was written. The
  // gratitude and the reflection are optional practices now: they are never
  // prompted here, so they can never leave a day looking unfinished.
  const morningDone = !!useDailyStateStore(selectStateFor(today, 'morning'));
  const reflectionDone = !!useDailyStateStore(selectStateFor(today, 'evening'));
  const morningSkipped = useRitualSkipStore(selectRitualSkipped('morning', today));
  const middaySkipped = useRitualSkipStore(selectRitualSkipped('midday', today));
  const eveningSkipped = useRitualSkipStore(selectRitualSkipped('evening', today));
  // Read from the same slot the midday prompt writes to. This used to ask the
  // mood store whether any check-in happened to fall between 11:00 and 18:00:
  // a different table from the one the button filled in, so answering the
  // prompt did not always dismiss it, and a mood logged at lunch for another
  // reason did.
  const middayEntry = !!useDailyStateStore(selectStateFor(today, 'midday'));
  // ...and treat a reading taken shortly *before* the window as answering it.
  //
  // Midday asks the momentary block and nothing else, so a check-in at 10:55
  // has already answered all four of its questions, but the window opens at
  // 11:00, and without this the app asked again ten minutes later. "You just
  // told me" is the one thing a prompt has to know.
  //
  // Deliberately not applied to the evening prompt: that one asks about the
  // day as a whole (loneliness, meaning, agency) which no earlier reading
  // covers, so a late-afternoon check-in must not silence it.
  const entries = useDailyStateStore((s) => s.entries);
  const answeredLate = entries.some(
    (e) =>
      e.eventDate === today &&
      e.recordedAt !== null &&
      hourOf(e.recordedAt) >= MIDDAY_FROM - MIDDAY_GRACE_HOURS,
  );
  const middayDone = middayEntry || answeredLate;
  // Closing the day is the *last* prompt of the day: hold it back until evening
  // (18:00) rather than nagging from the moment the morning ritual is done.
  // Subscribed, not read once, so the bar appears at the boundary without a
  // reload. Matches EveningReflectionCard's gate.
  const timeSlot = useTimeOfDay();
  const isEvening = timeSlot === 'evening' || timeSlot === 'night';
  const isMidday = timeSlot === 'midday' || timeSlot === 'afternoon';
  // The morning prompt keeps morning hours. Past 11:00 the greeting already
  // says "Good afternoon", and a bar still asking you to start your morning is
  // no longer a prompt: it is a reproach for a window that has closed. The
  // ritual itself stays open all day: it moves to the Morning quick action,
  // which is reachable whatever the hour.
  const isMorning = timeSlot === 'morning';

  // yesterday, unaccounted for
  // The day before, with nothing recorded against it at all. Until this row
  // existed the app could not tell that apart from a day the person was simply
  // not here, and every adherence rate in the app reads a blank day as a day
  // the thing did not happen, which is only true if they were here to not do it.
  //
  // Two answers, and both of them record something: fill the day in, or say
  // there was nothing to log. Dismissing records nothing, which is also an
  // answer: the open log already knows the app was here.
  const yesterday = addDays(today, -1);
  const yesterdayClosed = useAppDayStore(selectDayClosed(yesterday));
  const yesterdayStates = useDailyStateStore((s) =>
    s.entries.some((e) => e.eventDate === yesterday),
  );
  const yesterdayMoods = useMoodCheckInStore((s) => s.checkIns.some((c) => c.date === yesterday));
  const yesterdayBlank = !yesterdayStates && !yesterdayMoods && !yesterdayClosed;

  const alerts: Alert[] = [];

  if (overdueCount > 0 && tasksDismissedFor !== today) {
    // Two days away left ten tasks to move one by one, and the repeating ones
    // could not be moved together at all. One action here, like every other row:
    // the overdue tasks themselves head Up next, just below. View is for the
    // ones Catch up leaves alone.
    const catchUp = planCatchUp(overdue, today);
    alerts.push({
      id: 'overdue',
      icon: 'alert-circle-outline',
      tone: theme.colors.danger,
      title: overdueCount === 1 ? '1 task is overdue' : `${overdueCount} tasks overdue`,
      subtitle:
        catchUp?.asks ?? `${overdueCount === 1 ? 'It’s' : 'They’re'} still waiting for you.`,
      viewLabel: catchUp ? 'Catch up' : 'View',
      onView: catchUp ? () => void catchUpWithUndo(catchUp) : onViewTasks,
      dismissLabel: 'Dismiss',
      onDismiss: () => setTasksDismissedFor(today),
    });
  }

  // the ritual slot
  // Each ritual prompts inside its own window: morning until 11:00, the midday
  // check-in from 11:00 to 18:00, the evening reflection after 18:00 so the day
  // isn't closed before it's over. A skip turns the prompt into an undo rather
  // than removing it.
  //
  // An unfinished morning no longer blocks the later prompts. It used to gate
  // the whole chain, so a day you never opened before lunch showed "Start your
  // morning" until midnight and never once offered the check-in.
  if (!morningDone && isMorning) {
    if (morningSkipped) {
      alerts.push({
        id: 'morning-skipped',
        icon: 'partly-sunny-outline',
        tone: theme.colors.textMuted,
        title: 'Morning skipped',
        subtitle: 'Changed your mind? It\u2019s still here.',
        viewLabel: 'Do it',
        onView: () => {
          onUnskipRitual('morning', today);
          onViewMorning();
        },
        dismissLabel: 'Leave it',
        onDismiss: () => setRitualDismissedFor(today),
        muted: true,
      });
    } else {
      alerts.push({
        id: 'morning',
        icon: 'partly-sunny-outline',
        tone: theme.colors.accentDeep,
        title: 'How are you this morning?',
        subtitle: 'Mood, energy, sleep. About thirty seconds.',
        viewLabel: 'Check in',
        onView: onViewMorning,
        dismissLabel: 'Skip',
        onDismiss: () => onSkipRitual('morning', today),
      });
    }
  } else if (isMidday && !middayDone) {
    // The gap the two rituals cannot see. Prompted only in the middle of the
    // day, and only until the middle of the day has actually been sampled.
    if (middaySkipped) {
      alerts.push({
        id: 'midday-skipped',
        icon: 'partly-sunny-outline',
        tone: theme.colors.textMuted,
        title: 'Check-in skipped',
        subtitle: 'Changed your mind? It\u2019s still here.',
        viewLabel: 'Do it',
        onView: () => {
          onUnskipRitual('midday', today);
          onViewCheckIn();
        },
        dismissLabel: 'Leave it',
        onDismiss: () => setRitualDismissedFor(today),
        muted: true,
      });
    } else {
      alerts.push({
        id: 'midday',
        icon: 'happy-outline',
        tone: theme.colors.info,
        title: 'How are you right now?',
        subtitle: 'Mood, energy and stress. Takes a moment.',
        viewLabel: 'Check in',
        onView: onViewCheckIn,
        dismissLabel: 'Skip',
        onDismiss: () => onSkipRitual('midday', today),
      });
    }
  } else if (isEvening && !reflectionDone) {
    if (eveningSkipped) {
      alerts.push({
        id: 'evening-skipped',
        icon: 'moon-outline',
        tone: theme.colors.textMuted,
        title: 'Evening skipped',
        subtitle: 'Changed your mind? It\u2019s still here.',
        viewLabel: 'Do it',
        onView: () => {
          onUnskipRitual('evening', today);
          onViewReflection();
        },
        dismissLabel: 'Leave it',
        onDismiss: () => setRitualDismissedFor(today),
        muted: true,
      });
    } else {
      alerts.push({
        id: 'evening',
        icon: 'moon-outline',
        tone: theme.colors.warning,
        title: 'How was today?',
        subtitle: 'Mood, energy and how the day landed. About a minute.',
        viewLabel: 'Check in',
        onView: onViewReflection,
        dismissLabel: 'Skip',
        onDismiss: () => onSkipRitual('evening', today),
      });
    }
  }

  if (yesterdayBlank && yesterdayDismissedFor !== today) {
    alerts.push({
      id: 'yesterday-blank',
      icon: 'calendar-clear-outline',
      tone: theme.colors.textMuted,
      title: 'Yesterday has nothing in it',
      subtitle: 'Fill it in, or record that there was nothing to log.',
      viewLabel: 'Fill in',
      onView: () => onViewDay(yesterday),
      dismissLabel: 'Nothing to log',
      onDismiss: () => onCloseDay(yesterday),
      // Both answers record something, so both are named.
      spellOutDismiss: true,
      // Quiet, like the recovery rows: this is a gap in the record, not
      // something going wrong with the day being lived.
      muted: true,
    });
  }

  const visible = alerts.filter(
    (a) => !(a.muted && a.id !== 'yesterday-blank' && ritualDismissedFor === today),
  );

  if (visible.length === 0) return null;

  return (
    <View style={styles.stack}>
      {visible.map((alert) => (
        <AlertRow key={alert.id} alert={alert} />
      ))}
    </View>
  );
}

function AlertRow({ alert }: { alert: Alert }) {
  const theme = useTheme();
  return (
    <View
      style={[styles.bar, { backgroundColor: alert.tone + '14', borderColor: alert.tone + '44' }]}
      accessibilityRole="alert"
    >
      <View style={[styles.icon, { backgroundColor: alert.tone + '22' }]}>
        <Ionicons name={alert.icon} size={15} color={alert.tone} />
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {alert.title}
        </Text>
        {/* Two lines: what Catch up will do has to be readable on a phone. */}
        <Text variant="caption" color="textMuted" numberOfLines={2}>
          {alert.subtitle}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={alert.onView}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={alert.viewLabel}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: alert.tone + '26' },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Text variant="caption" style={{ fontWeight: '700' }}>
            {alert.viewLabel}
          </Text>
        </Pressable>
        {alert.spellOutDismiss ? (
          <Pressable
            onPress={alert.onDismiss}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={alert.dismissLabel}
            style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}
          >
            <Text variant="caption" color="textMuted" style={styles.dismissText}>
              {alert.dismissLabel}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={alert.onDismiss}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={alert.dismissLabel}
            style={({ pressed }) => [styles.dismiss, pressed && { opacity: 0.6 }]}
          >
            <Ionicons name="close-outline" size={16} color={theme.colors.textMuted} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.sm, marginBottom: spacing.xl },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing['sm+'],
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: spacing['2xs'] },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  action: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['xs+'],
    borderRadius: radius.full,
  },
  dismiss: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  dismissText: { fontWeight: '600' },
});
