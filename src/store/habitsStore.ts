import { create } from 'zustand';

import { isManualGraceDay } from '@/hooks/useGraceMode';
import { habitsService } from '@/services/habitsService';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import {
  hydrateSyncLedger,
  noteDeletedLocally,
  noteDeletedRemotely,
  noteRestored,
  noteSynced,
  reconcileDeletions,
} from '@/services/syncLedger';
import { enqueueMissingCreates, useSyncQueue } from '@/services/syncQueue';
import type {
  Habit,
  HabitCadence,
  HabitCategory,
  HabitMeasure,
  HabitPauseReason,
  HabitSkip,
  HabitSkipReason,
  RoutineStepRef,
} from '@/types';
import {
  addCompletion,
  addPause,
  canTime,
  createId,
  currentStreak,
  dayAmount,
  fireCompletionFeedback,
  isMeasured,
  isPeriodComplete,
  isQuitHabit,
  isTiming,
  logAmount as logAmountPatch,
  logCompletionAt,
  logSlip as slipPatch,
  mergeByUpdatedAt,
  milestoneCrossed,
  noteOn,
  pauseAround,
  periodCompletions,
  rekeyLegacyIds,
  removeCompletion,
  removeLastAmount,
  removeLastSlip,
  resumeToday,
  shouldCelebrate,
  splitPending,
  stackLogPatch,
  streakUnits,
  timerDay,
  timerElapsedMs,
  timerMinutes,
  todayISO,
  unlogCompletion,
  unstackLogPatch,
  withNote,
  withScheduleChange,
} from '@/utils';

import { currentUserId } from './currentUser';
import { useMilestoneStore } from './milestoneStore';
import { memoSelector, memoSelectorByDay } from './selectorCache';
import { useSettingsStore } from './settingsStore';

export interface NewHabitInput {
  name: string;
  description?: string;
  icon: string;
  color: string;
  category: HabitCategory;
  cadence: HabitCadence;
  targetPerPeriod: number;
  unit?: string;
  /** Set for a habit measured in an amount; its target is then 1 a day. */
  measure?: HabitMeasure;
  /** 'quit' for a habit being broken: daily, target 1, never measured or
   *  reminded, with `allowance` slips a day that are fine. */
  kind?: 'build' | 'quit';
  allowance?: number;
  /** The first day it counts, when not today; a challenge's last day. */
  startDate?: string;
  endDate?: string;
  scheduleDays?: number[];
  intervalDays?: number;
  intervalStartDate?: string;
  monthDay?: number;
  nthWeek?: number;
  nthWeekday?: number;
  reminderEnabled?: boolean;
  reminderTime?: string;
  reminderWeekday?: number;
}

interface HabitsState {
  habits: Habit[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: NewHabitInput) => Promise<void>;
  update: (id: string, patch: Partial<Habit>) => Promise<void>;
  toggleToday: (id: string) => Promise<void>;
  toggleDate: (id: string, date: string) => Promise<void>;
  markComplete: (id: string) => Promise<void>;
  undoComplete: (id: string) => Promise<void>;
  /** Add one completion for `date` (default today), capped at the period target
   *  so a stepper can't overshoot 8/8. No-op once the period is complete. */
  increment: (id: string, date?: string) => Promise<void>;
  /** Log a day all the way to its target in one write — "done", for a habit
   *  counted several times. A no-op once the period is complete. */
  fillDate: (id: string, date: string) => Promise<void>;
  /** Remove every completion and any skip recorded for a day: "nothing
   *  happened". */
  clearDate: (id: string, date: string) => Promise<void>;
  /** Log an amount toward a measured habit's day. */
  logAmount: (id: string, date: string, value: number) => Promise<void>;
  /** Log a routine step's tick toward this habit, today (habit stacking).
   *  `amount` is what the tick is worth for a measured habit. */
  logFromStep: (id: string, via: RoutineStepRef, amount?: number) => Promise<void>;
  /** Take back exactly what a routine step logged toward this habit today. */
  unlogFromStep: (id: string, via: RoutineStepRef) => Promise<void>;
  /** Minutes habits: start a timer now. */
  startTimer: (id: string) => Promise<void>;
  /** Stop the running timer and log its minutes — or `minutes`, when the
   *  person corrected them — against the day it began. */
  stopTimer: (id: string, minutes?: number) => Promise<void>;
  /** Stop the running timer and log nothing. */
  discardTimer: (id: string) => Promise<void>;
  /** Set `date`'s note; blank removes it. */
  setNote: (id: string, date: string, text: string) => Promise<void>;
  /**
   * Persist a hand-chosen order: every id in `orderedIds` gets its position as
   * a dense `sortIndex`. Habits outside the list keep theirs. Only the habits
   * whose index changed are written.
   */
  reorder: (orderedIds: string[]) => Promise<void>;
  /** Take a habit off its schedule from `from` to `until` (inclusive; null =
   *  until resumed). */
  pause: (
    id: string,
    from: string,
    until: string | null,
    reason?: HabitPauseReason,
  ) => Promise<void>;
  /** Put a habit back on its schedule today. */
  resume: (id: string) => Promise<void>;
  /** The same pause for every active habit being built — a holiday. A quit
   *  habit has nothing due to pause. */
  pauseAll: (from: string, until: string | null, reason?: HabitPauseReason) => Promise<void>;
  resumeAll: () => Promise<void>;
  /** Remove one completion for `date` (default today); floors at zero. */
  decrement: (id: string, date?: string) => Promise<void>;
  /** Quit habits: record a slip on `date` (default today). */
  logSlip: (id: string, date?: string) => Promise<void>;
  /** Quit habits: take the last slip off `date` (default today). */
  removeSlip: (id: string, date?: string) => Promise<void>;
  /** Log or update a skip for the given date. keepStreak=true is an excused
   *  skip; keepStreak=false is an owned miss. Also clears any completion for
   *  that date. */
  logSkip: (
    id: string,
    date: string,
    keepStreak: boolean,
    note?: string,
    reason?: HabitSkipReason,
  ) => Promise<void>;
  /** Remove any skip logged for the given date. */
  clearSkip: (id: string, date: string) => Promise<void>;
  setReminder: (
    id: string,
    reminder: { enabled: boolean; time?: string; weekday?: number },
  ) => Promise<void>;
  archive: (id: string) => Promise<void>;
  /** Bring an archived habit back, history intact. */
  unarchive: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Drop a habit the server has already deleted (a realtime DELETE). Local only. */
  forget: (id: string) => void;
  /** Reinserts a previously-removed habit (used by the undo toast). */
  restore: (habit: Habit) => Promise<void>;
}

/** The streak as the screens show it — grace window included — so a milestone
 *  is announced at the number the flame next to the habit says. */
function shownStreak(habit: Habit): number {
  const { graceFrom, graceUntil } = useSettingsStore.getState();
  if (!graceFrom || !graceUntil) return currentStreak(habit);
  return currentStreak(habit, {
    isGraceDay: (d) => isManualGraceDay(d, { from: graceFrom, until: graceUntil }),
  });
}

/**
 * The cue after a log: the milestone, if this log just took the streak past
 * one, else the ordinary tick — one cue, not two on top of each other.
 */
function feedbackAfterLog(habit: Habit, before: number, updated: Habit | undefined) {
  const mark = updated ? milestoneCrossed(updated, before, shownStreak(updated)) : null;
  if (mark !== null && shouldCelebrate(habit.id, mark, todayISO())) {
    void fireCompletionFeedback('streakMilestone');
    useMilestoneStore.getState().show({
      habitName: habit.name,
      mark,
      unit: streakUnits(habit),
    });
  } else {
    void fireCompletionFeedback('habitLogged');
  }
}

function persist(habits: Habit[]) {
  void cache.set(StorageKeys.habits, habits);
}

/** When `completing`, returns a patch that strips any skip logged for `date` so
 *  done and skipped stay mutually exclusive. Returns `{}` (no skip change) when
 *  not completing or when there's nothing to clear. */
function clearSkipPatch(
  completing: boolean,
  habit: Habit,
  date: string,
): Partial<Pick<Habit, 'skips'>> {
  if (!completing || !habit.skips?.some((s) => s.date === date)) return {};
  return { skips: habit.skips.filter((s) => s.date !== date) };
}

export const useHabitsStore = create<HabitsState>((set, get) => ({
  habits: [],
  loaded: false,

  async load() {
    const cached = await cache.get<Habit[]>(StorageKeys.habits);
    if (cached) set({ habits: cached, loaded: true });

    const uid = currentUserId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    await hydrateSyncLedger();
    try {
      // Settle deletions first, so a habit deleted on another device isn't read
      // as one the server never received — and re-uploaded.
      const { remote, local } = reconcileDeletions(
        'habits',
        await habitsService.list(uid),
        get().habits,
      );
      // Preserve locally-created records that never synced; LWW merge the rest.
      // Pre-UUID-migration ids get real ones first, or they can never be
      // inserted and the queue fails on them forever.
      const { records: merged } = rekeyLegacyIds(mergeByUpdatedAt(local, remote));
      const { pending } = splitPending(remote, merged);
      // Habits the server has never seen get (re-)queued so they stop being
      // stranded on this device — see `enqueueMissingCreates`.
      enqueueMissingCreates('habits', pending, uid);
      set({ habits: merged, loaded: true });
      persist(merged);
      noteSynced(
        'habits',
        remote.map((h) => h.id),
      );
    } catch {
      set({ loaded: true });
    }
  },

  async add(input) {
    const uid = currentUserId();
    const now = new Date().toISOString();
    if (input.kind === 'quit') {
      // A habit being broken has no schedule to keep: daily, so its history
      // reads by day, and nothing measured or reminded.
      input = {
        ...input,
        cadence: 'daily',
        targetPerPeriod: 1,
        unit: undefined,
        measure: undefined,
        reminderEnabled: false,
        reminderTime: undefined,
        reminderWeekday: undefined,
      };
    }
    const stepped = input.cadence === 'interval' || input.cadence === 'perDays';
    const habit: Habit = {
      id: createId('habit'),
      userId: uid ?? 'local',
      name: input.name.trim(),
      description: input.description?.trim() || undefined,
      icon: input.icon,
      color: input.color,
      category: input.category,
      cadence: input.cadence,
      targetPerPeriod: input.measure ? 1 : input.targetPerPeriod,
      unit: !input.measure && input.targetPerPeriod > 1 ? input.unit : undefined,
      ...(input.measure && { measure: input.measure }),
      ...(input.kind === 'quit' && {
        kind: 'quit' as const,
        allowance: Math.max(0, Math.round(input.allowance ?? 0)),
        slipLog: [],
      }),
      scheduleDays: input.cadence === 'specificDays' ? input.scheduleDays : undefined,
      // One grid of N-day steps from an anchor: an interval habit is due on
      // its steps, a per-days one owes its target within each.
      intervalDays: stepped ? input.intervalDays : undefined,
      // Steps run from the day it starts, which need not be today.
      intervalStartDate: stepped
        ? (input.intervalStartDate ?? input.startDate ?? todayISO())
        : undefined,
      monthDay: input.cadence === 'monthly' ? input.monthDay : undefined,
      nthWeek: input.cadence === 'nthWeekday' ? input.nthWeek : undefined,
      nthWeekday: input.cadence === 'nthWeekday' ? input.nthWeekday : undefined,
      completedDates: [],
      reminderEnabled: input.reminderEnabled ?? false,
      reminderTime: input.reminderTime,
      reminderWeekday: input.reminderWeekday,
      ...(input.startDate && { startDate: input.startDate }),
      ...(input.endDate && { endDate: input.endDate }),
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    const next = [...get().habits, habit];
    set({ habits: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await habitsService.create(habit);
        set({ habits: get().habits.map((h) => (h.id === habit.id ? saved : h)) });
        persist(get().habits);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'habits',
          kind: 'create',
          recordId: habit.id,
          userId: uid,
          payload: habit as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async update(id, patch) {
    // One timestamp for the edit, used locally, sent to the server and
    // queued with the op — so a write that waits days in the outbox still
    // claims the moment it was made. See services/conditionalUpdate.ts.
    // An edit to the schedule dates itself: the days before today keep the
    // schedule they had (see utils/habitSchedule.ts).
    const current = get().habits.find((h) => h.id === id);
    const edit = {
      ...patch,
      ...(current ? withScheduleChange(current, patch, todayISO()) : {}),
      updatedAt: new Date().toISOString(),
    };
    const next = get().habits.map((h) => (h.id === id ? { ...h, ...edit } : h));
    set({ habits: next });
    persist(next);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      try {
        await habitsService.update(id, edit);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'habits',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: edit as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async toggleToday(id) {
    await get().toggleDate(id, todayISO());
  },

  async toggleDate(id, date) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    const completing = !isPeriodComplete(habit, date);
    const completedDates = completing
      ? addCompletion(habit.completedDates, date)
      : removeCompletion(habit.completedDates, date);
    // The time is only meaningful for the day it happened on. Back-dating a
    // completion records that it was done, with no claim about when.
    const completionLog = completing
      ? logCompletionAt(habit.completionLog, date)
      : unlogCompletion(habit.completionLog, date);
    // Done and skipped are mutually exclusive: completing a day clears any skip
    // logged for it, so the two flags can never coexist (which read as the skip
    // "coming back" on other screens).
    await get().update(id, {
      completedDates,
      completionLog,
      ...clearSkipPatch(completing, habit, date),
    });
  },

  async markComplete(id) {
    await get().increment(id);
  },

  async undoComplete(id) {
    await get().decrement(id);
  },

  async increment(id, date = todayISO()) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    // Cap at the period target: for a daily 8× habit that's 8 per day, for a
    // weekly 3× habit that's 3 per week. `isPeriodComplete` encodes both.
    if (isPeriodComplete(habit, date)) return;
    // A measured habit has no "one more" — an increment completes its day.
    if (isMeasured(habit)) return get().fillDate(id, date);
    const before = shownStreak(habit);
    await get().update(id, {
      completedDates: addCompletion(habit.completedDates, date),
      completionLog: logCompletionAt(habit.completionLog, date),
      // Completing clears any skip for the day (mutually exclusive).
      ...clearSkipPatch(true, habit, date),
    });
    feedbackAfterLog(
      habit,
      before,
      get().habits.find((h) => h.id === id),
    );
  },

  async logAmount(id, date, value) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit || !isMeasured(habit) || !(value > 0)) return;
    const before = shownStreak(habit);
    const patch = logAmountPatch(habit, date, value);
    await get().update(id, {
      ...patch,
      // Anything logged makes the day not-skipped (mutually exclusive).
      ...clearSkipPatch(true, habit, date),
    });
    feedbackAfterLog(
      habit,
      before,
      get().habits.find((h) => h.id === id),
    );
  },

  async logFromStep(id, via, amount) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    const patch = stackLogPatch(habit, todayISO(), via, amount);
    if (!patch) return;
    const before = shownStreak(habit);
    await get().update(id, patch);
    // The step already made its sound; the habit speaks up only for a
    // milestone, which the step can't know it crossed.
    const updated = get().habits.find((h) => h.id === id);
    const mark = updated ? milestoneCrossed(updated, before, shownStreak(updated)) : null;
    if (mark !== null && shouldCelebrate(habit.id, mark, todayISO())) {
      void fireCompletionFeedback('streakMilestone');
      useMilestoneStore.getState().show({ habitName: habit.name, mark, unit: streakUnits(habit) });
    }
  },

  async unlogFromStep(id, via) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    const patch = unstackLogPatch(habit, todayISO(), via);
    if (patch) await get().update(id, patch);
  },

  async startTimer(id) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit || !canTime(habit) || isTiming(habit)) return;
    await get().update(id, { timerStartedAt: new Date().toISOString() });
  },

  async stopTimer(id, minutes) {
    const habit = get().habits.find((h) => h.id === id);
    const day = habit ? timerDay(habit) : null;
    if (!habit || !day) return;
    // No longer in minutes (edited while it ran): nothing to log it as.
    if (!canTime(habit)) return get().discardTimer(id);
    const now = new Date();
    const value = minutes ?? timerMinutes(timerElapsedMs(habit, now));
    if (!(value > 0)) return get().discardTimer(id);
    const before = shownStreak(habit);
    // One write: the minutes in, the timer cleared. Logged as live on the day
    // it began — it was timed, not back-dated — even when it ran past midnight.
    await get().update(id, {
      ...logAmountPatch(habit, day, value, now, day),
      ...clearSkipPatch(true, habit, day),
      timerStartedAt: undefined,
    });
    feedbackAfterLog(
      habit,
      before,
      get().habits.find((h) => h.id === id),
    );
  },

  async setNote(id, date, text) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    const patch = withNote(habit, date, text);
    // Nothing changed: no write, and no sync of an identical row.
    if ((patch.notes?.[date] ?? '') === noteOn(habit, date)) return;
    await get().update(id, patch);
  },

  async discardTimer(id) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit || !isTiming(habit)) return;
    await get().update(id, { timerStartedAt: undefined });
  },

  async fillDate(id, date) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit || isPeriodComplete(habit, date)) return;
    // For a measured habit, "done" logs what is left of the target.
    if (isMeasured(habit)) {
      return get().logAmount(id, date, habit.measure.target - dayAmount(habit, date));
    }
    const missing = Math.max(1, habit.targetPerPeriod) - periodCompletions(habit, date);
    let completedDates = habit.completedDates;
    let completionLog = habit.completionLog;
    for (let i = 0; i < missing; i += 1) {
      completedDates = addCompletion(completedDates, date);
      completionLog = logCompletionAt(completionLog, date);
    }
    await get().update(id, {
      completedDates,
      completionLog,
      ...clearSkipPatch(true, habit, date),
    });
    void fireCompletionFeedback('habitLogged');
  },

  async clearDate(id, date) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    await get().update(id, {
      completedDates: habit.completedDates.filter((d) => d !== date),
      completionLog: (habit.completionLog ?? []).filter((e) => e.date !== date),
      ...(habit.amountLog?.some((e) => e.date === date) && {
        amountLog: habit.amountLog.filter((e) => e.date !== date),
      }),
      ...(habit.skips?.some((s) => s.date === date) && {
        skips: habit.skips.filter((s) => s.date !== date),
      }),
    });
  },

  async decrement(id, date = todayISO()) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    // A measured habit takes off the last amount logged, not one tap.
    if (isMeasured(habit)) {
      await get().update(id, removeLastAmount(habit, date));
      return;
    }
    await get().update(id, {
      completedDates: removeCompletion(habit.completedDates, date),
      completionLog: unlogCompletion(habit.completionLog, date),
    });
  },

  async setReminder(id, reminder) {
    // The reminder engine (useReminderSync) reschedules off the updated habit.
    await get().update(id, {
      reminderEnabled: reminder.enabled,
      reminderTime: reminder.time,
      reminderWeekday: reminder.weekday,
    });
  },

  async reorder(orderedIds) {
    const position = new Map(orderedIds.map((id, i) => [id, i]));
    const changed = get().habits.filter((h) => {
      const idx = position.get(h.id);
      return idx !== undefined && h.sortIndex !== idx;
    });
    for (const h of changed) await get().update(h.id, { sortIndex: position.get(h.id)! });
  },

  async pause(id, from, until, reason) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    await get().update(id, addPause(habit, from, until, reason));
  },

  async resume(id) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit) return;
    await get().update(id, resumeToday(habit));
  },

  async logSlip(id, date = todayISO()) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit || !isQuitHabit(habit)) return;
    await get().update(id, slipPatch(habit, date));
  },

  async removeSlip(id, date = todayISO()) {
    const habit = get().habits.find((h) => h.id === id);
    if (!habit || !isQuitHabit(habit)) return;
    const patch = removeLastSlip(habit, date);
    if (patch) await get().update(id, patch);
  },

  async pauseAll(from, until, reason) {
    for (const h of get().habits.filter((x) => !x.archived && !isQuitHabit(x))) {
      await get().pause(h.id, from, until, reason);
    }
  },

  async resumeAll() {
    const today = todayISO();
    for (const h of get().habits.filter((x) => !x.archived && pauseAround(x, today))) {
      await get().resume(h.id);
    }
  },

  async archive(id) {
    await get().update(id, { archived: true });
  },

  async unarchive(id) {
    await get().update(id, { archived: false });
  },

  forget(id) {
    noteDeletedRemotely('habits', id);
    if (!get().habits.some((h) => h.id === id)) return;
    const next = get().habits.filter((h) => h.id !== id);
    set({ habits: next });
    persist(next);
  },

  async remove(id) {
    const next = get().habits.filter((h) => h.id !== id);
    set({ habits: next });
    persist(next);
    // Tombstone first: until the server stops returning this row, a load would
    // otherwise merge it straight back in.
    noteDeletedLocally('habits', id);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      try {
        await habitsService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'habits',
          kind: 'delete',
          recordId: id,
          userId: uid,
          payload: {},
        });
      }
    }
  },

  async restore(habit) {
    const next = [...get().habits.filter((h) => h.id !== habit.id), habit];
    set({ habits: next });
    persist(next);
    // Undo of a delete — lift the tombstone or the next load would re-remove it.
    noteRestored('habits', habit.id);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      const queueRestore = () =>
        useSyncQueue.getState().enqueue({
          entity: 'habits',
          kind: 'restore',
          recordId: habit.id,
          userId: uid,
          payload: habit as unknown as Record<string, unknown>,
        });
      // A delete that is still queued would otherwise run after this and
      // remove the habit again; one already on the wire must land first.
      if (useSyncQueue.getState().withdrawDelete('habits', habit.id) === 'sending') {
        queueRestore();
        return;
      }
      try {
        await habitsService.create(habit);
      } catch {
        queueRestore();
      }
    }
  },

  async logSkip(id, date, keepStreak, note, reason) {
    const now = new Date().toISOString();
    const next = get().habits.map((h) => {
      if (h.id !== id) return h;
      const cleaned = (h.skips ?? []).filter((s) => s.date !== date);
      const skip: HabitSkip = { date, keepStreak, note, ...(reason && { reason }), createdAt: now };
      return {
        ...h,
        // Skipping a day clears any completion for that day — done and skipped
        // are mutually exclusive by design.
        completedDates: h.completedDates.filter((d) => d !== date),
        skips: [...cleaned, skip],
        updatedAt: now,
      };
    });
    set({ habits: next });
    persist(next);
    void fireCompletionFeedback('skipped');
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      const patched = next.find((h) => h.id === id);
      if (patched) {
        const patch = {
          completedDates: patched.completedDates,
          skips: patched.skips,
          updatedAt: now,
        } as Partial<Habit>;
        try {
          await habitsService.update(id, patch);
        } catch {
          useSyncQueue.getState().enqueue({
            entity: 'habits',
            kind: 'update',
            recordId: id,
            userId: uid,
            payload: patch as unknown as Record<string, unknown>,
          });
        }
      }
    }
  },

  async clearSkip(id, date) {
    const now = new Date().toISOString();
    const next = get().habits.map((h) => {
      if (h.id !== id) return h;
      return {
        ...h,
        skips: (h.skips ?? []).filter((s) => s.date !== date),
        updatedAt: now,
      };
    });
    set({ habits: next });
    persist(next);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      const patched = next.find((h) => h.id === id);
      if (patched) {
        const patch = { skips: patched.skips, updatedAt: now } as Partial<Habit>;
        try {
          await habitsService.update(id, patch);
        } catch {
          useSyncQueue.getState().enqueue({
            entity: 'habits',
            kind: 'update',
            recordId: id,
            userId: uid,
            payload: patch as unknown as Record<string, unknown>,
          });
        }
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────
export const selectActiveHabits = memoSelector(
  (s: HabitsState) => s.habits,
  (s: HabitsState) => s.habits.filter((h) => !h.archived),
);

/** Archived habits, most recently archived first (by last edit). */
export const selectArchivedHabits = memoSelector(
  (s: HabitsState) => s.habits,
  (s: HabitsState) =>
    s.habits
      .filter((h) => h.archived)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0)),
);

export const selectHabitsDoneToday = memoSelectorByDay(
  (s: HabitsState) => s.habits,
  (s: HabitsState) => s.habits.filter((h) => !h.archived && isPeriodComplete(h, todayISO())),
);

export const selectHabitById = (id: string) => (s: HabitsState) =>
  s.habits.find((h) => h.id === id) ?? null;
