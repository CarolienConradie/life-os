import type { ISODateString, Task, TaskStep } from '@/types';

import { isRecurring } from './recurrence';

/**
 * A task's steps, per occurrence. A one-off's step is done once ticked. A
 * repeat's step is done only for the occurrence it was ticked for — `doneOn` is
 * that occurrence's date — so the next one starts fresh with nothing to reset.
 * The first steps lived on the series as a plain flag, and a repeat's ticks
 * never cleared.
 */

/** The day steps are ticked for: a repeat's occurrence — the one a row or page
 *  is about, else the one owed next — and for a one-off, today. */
export function stepDay(
  task: Task,
  today: ISODateString,
  occurrence?: ISODateString,
): ISODateString {
  return isRecurring(task.recurrence) ? (occurrence ?? task.dueDate ?? today) : today;
}

export function isStepDone(task: Task, step: TaskStep, day: ISODateString): boolean {
  return isRecurring(task.recurrence) ? step.doneOn === day : !!step.doneOn;
}

/** "2 of 5": how many of a task's steps are done for `day`. */
export function stepProgress(task: Task, day: ISODateString): { done: number; total: number } {
  const steps = task.steps ?? [];
  return { done: steps.filter((s) => isStepDone(task, s, day)).length, total: steps.length };
}

/** The steps with one ticked for `day`, or un-ticked if it was. */
export function withStepToggled(task: Task, stepId: string, day: ISODateString): TaskStep[] {
  return (task.steps ?? []).map((s) => {
    if (s.id !== stepId) return s;
    if (isStepDone(task, s, day)) return { id: s.id, title: s.title };
    return { ...s, doneOn: day };
  });
}
