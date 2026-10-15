import type { ISODateString, Routine } from '@/types';

import { runTiming } from './analytics/routines';
import { formatDuration, todayISO } from './date';

/**
 * The finish summary: "Done in 34 min, 4 min under plan · 1 step set aside".
 *
 * The length is Analytics' own (`runTiming`): from the start to the last
 * decision, pauses left out, and nothing at all when the steps were ticked in
 * a batch at the end or the run was left for hours — so when there is no
 * honest length, the summary says nothing rather than guess one.
 *
 * The plan it is measured against is the steps that were done. A morning in
 * essentials only is not "20 min under plan" for having set half of it aside;
 * it is measured against the half it kept. A plan only stands when every step
 * done has a length, or — nothing set aside — the routine has a length of its
 * own. Over or under is a fact about the clock: the surfaces print it in the
 * same quiet colour either way.
 */
export interface RunFinish {
  /** The run's length, in whole minutes. */
  minutes: number;
  /** Minutes against the plan for the steps done: negative is under. Absent
   *  without a plan to measure against. */
  vsPlan?: number;
  /** Steps set aside today. */
  setAside: number;
}

/** Today's finished run, or null: not finished, or no length to give. */
export function runFinish(routine: Routine, date: ISODateString = todayISO()): RunFinish | null {
  const total = runTiming(routine, date).totalMinutes;
  if (total === undefined) return null;
  const minutes = Math.max(1, Math.round(total));
  const plan = planForStepsDone(routine);
  const setAside = (routine.skippedStepIds ?? []).length;
  return { minutes, ...(plan !== undefined && { vsPlan: minutes - plan }), setAside };
}

function planForStepsDone(routine: Routine): number | undefined {
  const skipped = routine.skippedStepIds ?? [];
  if (skipped.length === 0 && routine.durationMinutes) return routine.durationMinutes;
  const done = routine.steps.filter((s) => routine.completedStepIds.includes(s.id));
  if (done.length === 0 || done.some((s) => !s.durationMinutes)) return undefined;
  return done.reduce((t, s) => t + s.durationMinutes!, 0);
}

/** "34 min", "1h 12m". */
export function runMinutesLabel(minutes: number): string {
  return minutes < 60 ? `${minutes} min` : formatDuration(minutes);
}

/** "Done in 34 min, 4 min under plan · 1 step set aside". */
export function finishLine({ minutes, vsPlan, setAside }: RunFinish): string {
  const against =
    vsPlan === undefined
      ? ''
      : vsPlan === 0
        ? ', right on plan'
        : vsPlan < 0
          ? `, ${-vsPlan} min under plan`
          : `, ${vsPlan} min over plan`;
  const aside = setAside > 0 ? ` · ${setAside} ${setAside === 1 ? 'step' : 'steps'} set aside` : '';
  return `Done in ${runMinutesLabel(minutes)}${against}${aside}`;
}
