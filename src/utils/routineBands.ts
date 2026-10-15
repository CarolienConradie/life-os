import type { ISODateString, Routine } from '@/types';

import { runTiming } from './analytics/routines';
import { stepEventsOn } from './completionLog';
import { formatClock, todayISO } from './date';
import { minutesOfDay } from './dayTimeline';
import { routineClock } from './routineClock';
import { isRoutineScheduledOn, stoppedAtOn, withDailyReset } from './routineDay';
import { runMinutesLabel } from './routineFinish';
import { standsInFor, startOn, substituteFor } from './routineHistory';
import {
  isRoutineSkippedOn,
  routineLengthMinutes,
  routinePlannedTime,
  routineStartedTimeOn,
} from './routineStatus';
import { stepsFor } from './routineSteps';

/**
 * A routine on the Plan tab's day: where it sits, how long it is, and its steps.
 *
 * Once run, the band is the run: its recorded start, and its real length — to
 * the last step decided, or, for one under way today, to where the clock says
 * it will end. Before that it is the day's plan: its planned start, and the
 * length of the steps that day asks for. A past day reads its start log, never
 * the plan, so a morning begun at 7:40 sits at 7:40 a week later.
 *
 * With nothing to give a length — no steps with minutes, no length of its own
 * — the band is drawn short and says so, rather than a 45-minute guess that
 * booked time the routine never claimed.
 */
export interface RoutineBandSegment {
  stepId: string;
  title: string;
  emoji?: string;
  minutes: number;
  state: 'done' | 'skipped' | 'open';
}

export interface RoutineBand {
  routine: Routine;
  startMinutes: number;
  durationMinutes: number;
  /** Read from the plan, a finished or begun run, or a run under way now. */
  source: 'plan' | 'run' | 'running';
  /** No length to draw: shown short, labelled. */
  lengthUnknown: boolean;
  /** A second line: how it went, or what happened to it. */
  caption?: string;
  /** The routine that took its slot — the band stays, as a trace of the plan. */
  replacedBy?: Routine;
  /** Here only because it stood in for another routine. */
  standingInFor?: Routine;
  /** The day's steps by their planned minutes — empty unless every one has a
   *  length, since a part-sized band would draw some steps as nothing. */
  segments: RoutineBandSegment[];
}

/** How tall a band with no length is drawn, in minutes. */
export const UNKNOWN_LENGTH_MINUTES = 20;

const MIN = 60_000;
const clockOf = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function routineBands(
  routines: Routine[],
  date: ISODateString,
  now: number = Date.now(),
  today: ISODateString = todayISO(),
): RoutineBand[] {
  const bands: RoutineBand[] = [];
  for (const raw of routines) {
    if (raw.steps.length === 0) continue;
    // Today's live state is read through the daily reset; another day is read
    // from its logs, which the reset doesn't touch.
    const r = date === today ? withDailyReset(raw, date) : raw;
    const standingInFor = standsInFor(routines, r, date)[0];
    // Its own days, or standing in for a routine whose day it is.
    if (!isRoutineScheduledOn(r, date) && !standingInFor) continue;
    // Skipped outright: gone from the plan.
    if (isRoutineSkippedOn(r, date)) continue;
    const replacedBy = substituteFor(routines, r, date);

    const logged = startOn(r.startLog, date);
    // Not started: its own plan — or, standing in, the slot it took over. An
    // on-demand Plan B has no time of its own to sit at.
    const startClock = logged
      ? clockOf(logged.at)
      : (routineStartedTimeOn(r, date) ??
        routinePlannedTime(r, date) ??
        (standingInFor ? routinePlannedTime(standingInFor, date) : undefined));
    const startMinutes = minutesOfDay(startClock);
    if (startMinutes === null || !startClock) continue;

    const finished = (r.completedDates ?? []).includes(date);
    const total = finished ? runTiming(r, date).totalMinutes : undefined;
    const decisions = stepEventsOn(r.stepLog, date);
    const lastDecision = decisions[decisions.length - 1];
    // Under way now — not left hours ago, when the clock's "ends at" is only
    // now plus what's left, and would stretch the band across the afternoon.
    const clock = logged && date === today && !finished ? routineClock(r, now, date) : null;
    const running = !!clock && !clock.left;

    let source: RoutineBand['source'] = 'plan';
    let duration = 0;
    if (total !== undefined) {
      source = 'run';
      duration = Math.max(1, Math.round(total));
    } else if (running && clock && logged) {
      source = 'running';
      duration = Math.max(1, Math.round((clock.endsAt - new Date(logged.at).getTime()) / MIN));
    } else if (logged && lastDecision && lastDecision.at > logged.at) {
      source = 'run';
      duration = Math.max(
        1,
        Math.round((new Date(lastDecision.at).getTime() - new Date(logged.at).getTime()) / MIN),
      );
    } else {
      duration = routineLengthMinutes(r, date);
    }
    const lengthUnknown = duration <= 0;
    if (lengthUnknown) duration = UNKNOWN_LENGTH_MINUTES;

    const status = new Map(decisions.map((e) => [e.stepId, e.status]));
    const steps = stepsFor(r, date);
    const segments: RoutineBandSegment[] = steps.every((s) => (s.durationMinutes ?? 0) > 0)
      ? steps.map((s) => ({
          stepId: s.id,
          title: s.title,
          ...(s.emoji && { emoji: s.emoji }),
          minutes: s.durationMinutes!,
          state:
            status.get(s.id) === 'completed'
              ? 'done'
              : status.get(s.id) === 'skipped'
                ? 'skipped'
                : 'open',
        }))
      : [];

    const how = finished
      ? total !== undefined
        ? `Done · ${runMinutesLabel(duration)}`
        : 'Done'
      : source === 'running' || (logged && date === today && !stoppedAtOn(r, date))
        ? `Started ${formatClock(startClock)}`
        : logged
          ? stoppedAtOn(r, date)
            ? 'Stopped'
            : 'Begun, not finished'
          : lengthUnknown
            ? 'length not set'
            : undefined;
    const caption = replacedBy
      ? `${replacedBy.name} instead`
      : [standingInFor && `instead of ${standingInFor.name}`, how].filter(Boolean).join(' · ') ||
        undefined;

    bands.push({
      routine: raw,
      startMinutes,
      durationMinutes: duration,
      source,
      lengthUnknown,
      ...(caption && { caption }),
      ...(replacedBy && { replacedBy }),
      ...(standingInFor && { standingInFor }),
      segments,
    });
  }
  return bands;
}
