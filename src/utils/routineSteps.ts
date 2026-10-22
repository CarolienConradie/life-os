import type { ISODateString, Routine, RoutineStep } from '@/types';

import { todayISO } from './date.ts';

/**
 * Which of a routine's steps belong to a day, and which of those a run asks for.
 *
 * Every reader of "handled" — the day's state, the player's next step, the
 * finish, essentials only, the clock, the plan's length, Analytics' step rates
 * and stopping point — goes through these two, so a step that is not on today
 * or is optional reads the same way everywhere.
 *
 * - **A step's own days** ("Pack gym bag", Mon and Wed): on other days it is
 *   not there at all — not listed, not asked for, not counted.
 * - **An optional step** is there and can be done, but it is never the step
 *   the player asks for next, and a run finishes without it: an optional step
 *   left untouched is an absence, not a skip. If every step that day is
 *   optional, they are all asked for — a run has to be made of something.
 */

const weekdayOf = (date: ISODateString) => new Date(`${date}T00:00:00`).getDay();

/** Whether the step is on `date`: no days of its own means every day the
 *  routine runs. */
export function isStepOn(step: RoutineStep, date: ISODateString = todayISO()): boolean {
  return !step.days?.length || step.days.includes(weekdayOf(date));
}

/** The routine's steps on `date`, in order. */
export function stepsFor(routine: Routine, date: ISODateString = todayISO()): RoutineStep[] {
  return routine.steps.filter((s) => isStepOn(s, date));
}

/** The steps a run on `date` asks for: that day's, less the optional ones. */
export function requiredStepsFor(
  routine: Routine,
  date: ISODateString = todayISO(),
): RoutineStep[] {
  const steps = stepsFor(routine, date);
  const required = steps.filter((s) => !s.optional);
  return required.length > 0 ? required : steps;
}

/** A step's link, if it is one the app will open: http or https only. */
export function stepLink(step: RoutineStep): string | null {
  const url = step.url?.trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** The longest note a step keeps. */
export const STEP_NOTE_MAX = 280;

/** "🧘 Meditation" — the title with its emoji, where it has one. */
export function stepLabel(step: Pick<RoutineStep, 'title' | 'emoji'>): string {
  return step.emoji ? `${step.emoji} ${step.title}` : step.title;
}
