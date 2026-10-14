import type { Habit, ISODateString, RoutineStep, RoutineStepRef } from '@/types';

import { todayISO } from './date';
import { isMeasured, withAmountLog } from './habitMeasure';
import { addCompletion, isPeriodComplete, removeCompletion } from './streak';

/**
 * Habit stacking: a routine step that counts toward a habit.
 *
 * Meditating in the morning routine used to tick only the routine, so the
 * Meditate habit was either logged a second time by hand or went unrecorded in
 * one of the two places. Now a step can point at a habit, and ticking it logs
 * the habit for the day.
 *
 * Every log a step makes carries `via` — the routine and step — so the step's
 * own log, and only that, can be taken back when it is un-ticked: a habit also
 * logged by hand that day keeps the hand-logged entry. Skipping a step logs
 * nothing on the habit; a skipped step is a decision about the routine, not
 * about the habit.
 *
 * Pure: the stores own the writes, this owns the shape.
 */

const sameStep = (a: RoutineStepRef | undefined, b: RoutineStepRef) =>
  !!a && a.routineId === b.routineId && a.stepId === b.stepId;

/** Whether a step can count toward this habit. A quit habit counts slips, not
 *  doing, and an archived one is out of the day. */
export function canStack(habit: Habit): boolean {
  return !habit.archived && habit.kind !== 'quit';
}

/**
 * What one tick of `step` is worth toward `habit`, in the habit's unit:
 * undefined for a habit counted in taps (one tap), the link's amount for an
 * amount, and the link's amount else the step's own length for minutes.
 * Undefined for a measured habit means there is nothing to log.
 */
export function stackAmount(habit: Habit, step: RoutineStep): number | undefined {
  if (!isMeasured(habit)) return undefined;
  const amount = step.habit?.amount;
  if (amount && amount > 0) return amount;
  return habit.measure.kind === 'minutes' ? step.durationMinutes : undefined;
}

/** Whether this step already logged toward the habit on `date`. */
export function stackedBy(habit: Habit, date: ISODateString, via: RoutineStepRef): boolean {
  return (
    (habit.completionLog ?? []).some((e) => e.date === date && sameStep(e.via, via)) ||
    (habit.amountLog ?? []).some((e) => e.date === date && sameStep(e.via, via))
  );
}

/** The step that logged the habit on `date`, if one did — "Done in Morning flow". */
export function stackedOn(habit: Habit, date: ISODateString): RoutineStepRef | undefined {
  return (
    (habit.completionLog ?? []).find((e) => e.date === date && e.via)?.via ??
    (habit.amountLog ?? []).find((e) => e.date === date && e.via)?.via
  );
}

/**
 * The patch that logs a step's tick toward its habit, or null when there is
 * nothing to log: the habit can't be stacked, this step already logged it, a
 * habit counted in taps is already done for its period (the tick doesn't push
 * it past its target, as no tap does), or a measured habit has no amount.
 * Like any log, it clears a skip recorded for the day.
 */
export function stackLogPatch(
  habit: Habit,
  date: ISODateString,
  via: RoutineStepRef,
  amount: number | undefined,
  now: Date = new Date(),
  today: ISODateString = todayISO(),
): Partial<Habit> | null {
  if (!canStack(habit) || stackedBy(habit, date, via)) return null;
  const skips = habit.skips?.some((s) => s.date === date)
    ? { skips: habit.skips.filter((s) => s.date !== date) }
    : {};

  if (isMeasured(habit)) {
    if (!(amount && amount > 0)) return null;
    const entry = { date, value: amount, at: date === today ? now.toISOString() : null, via };
    const before = habit.completionLog?.length ?? 0;
    const patch = withAmountLog(habit, [...(habit.amountLog ?? []), entry], date, now, today);
    // The completion this amount made, if it met the day, came from the step.
    const completionLog = (patch.completionLog ?? []).map((e, i) =>
      i >= before && e.date === date ? { ...e, via } : e,
    );
    return { ...patch, completionLog, ...skips };
  }

  if (isPeriodComplete(habit, date)) return null;
  return {
    completedDates: addCompletion(habit.completedDates, date),
    completionLog: [...(habit.completionLog ?? []), { date, at: now.toISOString(), via }],
    ...skips,
  };
}

/**
 * The patch that takes back what a step logged on `date`, or null when it
 * logged nothing. Only the step's own entries go.
 */
export function unstackLogPatch(
  habit: Habit,
  date: ISODateString,
  via: RoutineStepRef,
  now: Date = new Date(),
  today: ISODateString = todayISO(),
): Partial<Habit> | null {
  if (isMeasured(habit)) {
    const log = habit.amountLog ?? [];
    const kept = log.filter((e) => !(e.date === date && sameStep(e.via, via)));
    if (kept.length === log.length) return null;
    const patch = withAmountLog(habit, kept, date, now, today);
    // Still met by what was logged by hand: the day stays done, but no longer
    // says it was done in the routine.
    const completionLog = (patch.completionLog ?? []).map((e) =>
      sameStep(e.via, via) ? { date: e.date, at: e.at } : e,
    );
    return { ...patch, completionLog };
  }

  const log = habit.completionLog ?? [];
  let index = -1;
  for (let i = log.length - 1; i >= 0; i -= 1) {
    if (log[i]!.date === date && sameStep(log[i]!.via, via)) {
      index = i;
      break;
    }
  }
  if (index < 0) return null;
  return {
    completedDates: removeCompletion(habit.completedDates, date),
    completionLog: [...log.slice(0, index), ...log.slice(index + 1)],
  };
}
