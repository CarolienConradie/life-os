import type { HabitSkipReason, ID, ISODateString, Routine, RoutineStepEvent } from '@/types';

import { addDays, localDayOf, todayISO } from '../date';
import { pausedWithin } from '../routineClock';
import { startOn, swapOn } from '../routineHistory';
import { isRoutineSkippedOn, routinePlannedTime } from '../routineStatus';
import { isStepOn } from '../routineSteps';
import { effectiveNOfSequence, medianInterval, percentRange, rateEstimate } from './estimate';
import { EVIDENCE_GATES, type Finding, finding } from './gate';
import { REASON_WORD } from './habits';

/**
 * What routines actually did, day by day.
 *
 * Everything here is **one variable about one routine** — a count, a rate, a
 * median — per `docs/ANALYTICS-PLAN.md`. Nothing relates a routine to mood,
 * sleep, the weather or anything else, at any sample size, and nothing
 * recommends, scores or targets. "Began 18 minutes after the time it is planned
 * for" is an observation; "you should start earlier" is not this app's to say.
 *
 * ── What the day-by-day roll-up will and will not claim ─────────────────────
 *
 * Two silences matter more than any of the numbers:
 *
 * 1. **Nothing before the routine existed is counted.** A routine created on
 *    Friday has one scheduled day in a 30-day window, not thirty — otherwise
 *    every new routine opens its life with four weeks of manufactured misses.
 *
 * 2. **A day with no start time is not a day with no start.** Start times only
 *    exist from migration 0045, and a routine can be finished without the log
 *    ever seeing a clock. Timing findings count *recorded starts* and say so;
 *    they never place an unrecorded one at a plausible hour.
 *
 * 3. **A day still in progress has not been missed.** A routine planned for
 *    this evening, looked at over lunch, is `pending` rather than `untouched`:
 *    it keeps its cell in the strip and stays out of both halves of the rate
 *    until the day has said something. Counting it as a miss made the run rate
 *    drop every midnight and climb back as the day was lived, which is movement
 *    in the instrument rather than in the routine.
 *
 * Everything else that came round unrecorded *is* counted as a miss. An
 * untouched day is not a hole in the dataset to be stepped around — the routine
 * was scheduled, nothing happened, and the denominator says so.
 */

// ── The day-by-day roll-up ───────────────────────────────────────────────────

/**
 * What became of one routine on one day.
 *
 * `replaced` is deliberately not `skipped`: the slot was used, by the routine
 * named in `substituteId`. Folding the two together would make a person who
 * always runs *something* look identical to one who runs nothing, which is the
 * single most misleading thing this roll-up could do.
 */
export type RoutineOutcome =
  | 'finished'
  | 'started'
  | 'skipped'
  | 'replaced'
  /** Scheduled, and nothing was recorded against it at all. A miss. */
  | 'untouched'
  /** Today, scheduled, nothing recorded *yet* — not a miss, not an outcome. */
  | 'pending';

export interface RoutineDay {
  date: ISODateString;
  outcome: RoutineOutcome;
  /** True when the routine's own schedule called for this day. */
  scheduled: boolean;
  /** True when it was on the day only because it stood in for another routine. */
  standIn: boolean;
  /** The clock time the plan called for, 'HH:mm' — as recorded at the time for
   *  a logged start, else as the routine reads now. */
  plannedTime?: string;
  /** The clock time it actually began, 'HH:mm'. Absent when unrecorded. */
  startedTime?: string;
  /** Minutes between the plan and the start; negative is early. Only present
   *  when *both* times are known. */
  driftMinutes?: number;
  /** What ran instead, on a replaced day. */
  substituteId?: ID;
  /** 1-based position of the first step left undecided, on a day that began and
   *  did not finish. */
  stoppedAtStep?: number;
}

export interface RoutineRun {
  routine: Routine;
  days: RoutineDay[];
}

/** 'HH:mm' → minutes past midnight. Undefined for anything unparseable, so a
 *  malformed time drops out of the arithmetic instead of becoming 0 (midnight),
 *  which would report every start as twelve hours late. */
function minutesOf(hhmm: string | undefined): number | undefined {
  if (!hhmm) return undefined;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return undefined;
  const hours = Number(m[1]);
  const mins = Number(m[2]);
  if (hours > 23 || mins > 59) return undefined;
  return hours * 60 + mins;
}

function clockOf(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function weekdayOf(date: ISODateString): number {
  return new Date(`${date}T00:00:00`).getDay();
}

/** Whether the routine's own schedule calls for `date` (empty days = daily).
 *  Never for an on-demand routine (migration 0062): it has no days to miss, and
 *  its rows are the days it stood in for another. */
function isScheduledOn(routine: Routine, date: ISODateString): boolean {
  if (routine.onDemand) return false;
  return routine.days.length === 0 || routine.days.includes(weekdayOf(date));
}

/** Every routine that `routine` stood in for on `date`. Kept local rather than
 *  imported so the roll-up can precompute it once per window. */
function standInDates(routines: Routine[], routine: Routine): Set<ISODateString> {
  const dates = new Set<ISODateString>();
  for (const other of routines) {
    for (const swap of other.swapLog ?? []) {
      if (swap.withRoutineId === routine.id) dates.add(swap.date);
    }
  }
  return dates;
}

/**
 * One row per day the routine was either scheduled or actually run, across the
 * window.
 *
 * A stand-in day is included even though the routine's own schedule does not
 * call for it — it ran, and a roll-up that omitted it would report a routine as
 * never having been done on a Tuesday while the timeline showed it running on
 * one.
 */
export function buildRoutineRuns(
  routines: Routine[],
  windowDays: number,
  today: ISODateString = todayISO(),
): RoutineRun[] {
  const from = addDays(today, -(windowDays - 1));

  return routines
    .filter((r) => r.active && r.steps.length > 0)
    .map((routine) => {
      const standIns = standInDates(routines, routine);
      // A routine cannot have missed a day that predates it.
      const born = localDayOf(routine.createdAt);
      const start = from > born ? from : born;
      const days: RoutineDay[] = [];

      for (let date = start; date <= today; date = addDays(date, 1)) {
        const scheduled = isScheduledOn(routine, date);
        const standIn = standIns.has(date);
        if (!scheduled && !standIn) continue;
        const day = dayFor(routine, date, scheduled, standIn);
        // The day is not over. Nothing recorded against it is not yet a miss.
        days.push(
          date === today && day.outcome === 'untouched' ? { ...day, outcome: 'pending' } : day,
        );
      }
      return { routine, days };
    });
}

function dayFor(
  routine: Routine,
  date: ISODateString,
  scheduled: boolean,
  standIn: boolean,
): RoutineDay {
  const swap = swapOn(routine, date);
  const start = startOn(routine.startLog, date);
  const finished = (routine.completedDates ?? []).includes(date);
  // The plan as it was recorded at the time, falling back to the routine's
  // current shape for a day that has no start entry to have captured it.
  const plannedTime = start?.plannedTime ?? routinePlannedTime(routine);
  const startedTime = start ? clockOf(start.at) : undefined;
  const plannedMin = minutesOf(plannedTime);
  const startedMin = minutesOf(startedTime);

  const outcome: RoutineOutcome = swap
    ? 'replaced'
    : isRoutineSkippedOn(routine, date)
      ? 'skipped'
      : finished
        ? 'finished'
        : start
          ? 'started'
          : 'untouched';

  // A day that was skipped or replaced did not begin, whatever a stale entry in
  // the log says. `skipToday` and `swapToday` both clear the day's start, so an
  // entry surviving alongside either is a contradiction — and reading it back
  // would count a morning that never happened as a start, and let it set the
  // median the punctuality finding reports.
  const began = outcome === 'finished' || outcome === 'started';
  const day: RoutineDay = {
    date,
    outcome,
    scheduled,
    standIn,
    plannedTime,
    startedTime: began ? startedTime : undefined,
  };
  if (began && plannedMin !== undefined && startedMin !== undefined) {
    day.driftMinutes = startedMin - plannedMin;
  }
  if (swap) day.substituteId = swap.withRoutineId;
  if (outcome === 'started') {
    const decided = new Set(
      (routine.stepLog ?? []).filter((e) => e.date === date).map((e) => e.stepId),
    );
    // The first step the day asked for and didn't get: an optional step, or
    // one on other days, is not where a run stops.
    const idx = routine.steps.findIndex(
      (s) => isStepOn(s, date) && !s.optional && !decided.has(s.id),
    );
    if (idx > 0) day.stoppedAtStep = idx + 1;
  }
  return day;
}

// ── Findings ─────────────────────────────────────────────────────────────────

/** How close to the plan still counts as "on time". A stated judgement call:
 *  a quarter of an hour is roughly the resolution at which a person plans a
 *  morning, and a tighter band would report ordinary life as lateness. */
export const ON_TIME_MINUTES = 15;

/** How many routines the list carries, most-scheduled first. Same ceiling as
 *  the habit list, for the same reason — a page you read, not one you scroll. */
const MAX_ROUTINE_FINDINGS = 6;

export function buildRoutineFindings(
  routines: Routine[],
  windowDays: number,
  today: ISODateString = todayISO(),
): Finding[] {
  return rankedRuns(routines, windowDays, today).flatMap((run) => [
    adherence(run),
    startPunctuality(run),
    finishRate(run),
    stopPoint(run),
    runLength(run),
    substitutions(run, routines),
    // Only for a routine skipped in the window: a "why" row on every routine
    // that was never skipped would be a question nobody asked.
    ...(run.days.some((d) => d.outcome === 'skipped') ? [skipReasons(run)] : []),
  ]);
}

/** The runs worth showing, busiest first. */
export function rankedRuns(
  routines: Routine[],
  windowDays: number,
  today: ISODateString = todayISO(),
): RoutineRun[] {
  return buildRoutineRuns(routines, windowDays, today)
    .filter((r) => r.days.length > 0)
    .sort((a, b) => b.days.length - a.days.length)
    .slice(0, MAX_ROUTINE_FINDINGS);
}

/**
 * Ran, out of the days it was meant to.
 *
 * "Ran" is finished *or* begun-and-left: starting a routine and stopping at
 * step three is not the same as never starting it, and the detail line keeps
 * the two apart rather than the headline hiding one inside the other. Replaced
 * days count as neither — they are reported separately, in `substitutions`,
 * because the honest reading of "I did the short one instead" is a different
 * event from both doing it and not.
 */
function adherence(run: RoutineRun): Finding {
  const { routine, days } = run;
  // Today, still undecided, is neither a run nor a miss — see refusal 3.
  const decided = days.filter((d) => d.outcome !== 'pending');
  const count = (outcome: RoutineOutcome) => decided.filter((d) => d.outcome === outcome).length;
  const finished = count('finished');
  const started = count('started');
  const ran = finished + started;

  return finding({
    id: `routine-adherence-${routine.id}`,
    title: routine.name,
    n: decided.length,
    gate: 'routineAdherence',
    unit: 'scheduled days',
    statement: () =>
      `Run on ${ran} of ${decided.length} scheduled days (${Math.round((ran / decided.length) * 100)}%).`,
    precision: () =>
      ratePrecision(ran, decided, (d) => d.outcome === 'finished' || d.outcome === 'started'),
    figure: () => `${Math.round((ran / decided.length) * 100)}%`,
    estimate: () =>
      rateFor(ran, decided, (d) => d.outcome === 'finished' || d.outcome === 'started'),
    // `untouched` is named rather than folded into `skipped`: both are misses
    // and the rate treats them alike, but one was a decision and the other was
    // silence, and a month of silence is a different thing to read than a month
    // of recorded skips.
    detail: () =>
      `${finished} finished, ${started} begun and left, ${count('skipped')} skipped, ${count('replaced')} replaced, ${count('untouched')} untouched.`,
  });
}

/**
 * When it actually begins, against when it is planned for.
 *
 * Median drift rather than mean: one 3am start on a bad night would drag an
 * average into describing a morning that has never happened. Counted only in
 * days where *both* the plan and the start are known — a routine with no
 * planned time has nothing to be late for, and an unrecorded start is not an
 * on-time one.
 */
function startPunctuality(run: RoutineRun): Finding {
  const { routine, days } = run;
  const timed = days.filter((d) => d.driftMinutes !== undefined);
  const drifts = timed.map((d) => d.driftMinutes!);
  const onTime = drifts.filter((d) => Math.abs(d) <= ON_TIME_MINUTES).length;
  const early = drifts.filter((d) => d < -ON_TIME_MINUTES).length;
  const planned = timed[timed.length - 1]?.plannedTime;

  return finding({
    id: `routine-punctuality-${routine.id}`,
    title: `${routine.name} — starting on time`,
    n: timed.length,
    gate: 'routineStartTime',
    unit: 'recorded starts',
    statement: () => {
      const m = median(drifts);
      const planFor = planned ? ` it is planned for (${planned})` : ' it is planned for';
      if (Math.abs(m) <= ON_TIME_MINUTES) {
        return `Usually begins within ${ON_TIME_MINUTES} minutes of the time${planFor}.`;
      }
      return m > 0
        ? `Usually begins ${minutesWord(m)} after the time${planFor}.`
        : `Usually begins ${minutesWord(-m)} before the time${planFor}.`;
    },
    precision: () => {
      const band = medianInterval(drifts);
      if (!band) return 'Too few recorded starts to say how far that typical time could move.';
      return `Consistent with a typical start anywhere from ${driftWord(band.low)} to ${driftWord(band.high)} against the plan.`;
    },
    figure: () => {
      const m = median(drifts);
      if (Math.abs(m) <= ON_TIME_MINUTES) return 'On time';
      return m > 0 ? `${m} min late` : `${-m} min early`;
    },
    estimate: () => {
      const m = median(drifts);
      const band = medianInterval(drifts) ?? { low: m, high: m };
      // Half an hour early to an hour late, widened if the starts need it.
      return {
        value: m,
        low: band.low,
        high: band.high,
        min: Math.min(-30, band.low),
        max: Math.max(60, band.high),
        unit: 'minutes' as const,
      };
    },
    detail: () => {
      const times = timed.map((d) => d.startedTime!).sort();
      return `Within ${ON_TIME_MINUTES} minutes on ${onTime} of ${timed.length} recorded starts (${early} of them early). Earliest ${times[0]}, latest ${times[times.length - 1]}.`;
    },
  });
}

/**
 * Finished, out of the days it began.
 *
 * The counterpart to adherence and the more interesting half: showing up and
 * finishing are different problems, and a routine you always start and rarely
 * complete is a routine that is too long, which a single "ran on 18 of 21 days"
 * would never reveal.
 */
function finishRate(run: RoutineRun): Finding {
  const { routine, days } = run;
  const begun = days.filter((d) => d.outcome === 'finished' || d.outcome === 'started');
  const finished = begun.filter((d) => d.outcome === 'finished').length;

  return finding({
    id: `routine-finish-${routine.id}`,
    title: `${routine.name} — finishing what you start`,
    n: begun.length,
    gate: 'routineFinish',
    unit: 'days it began',
    statement: () =>
      `Finished on ${finished} of ${begun.length} days it began (${Math.round(
        (finished / begun.length) * 100,
      )}%).`,
    precision: () => ratePrecision(finished, begun, (d) => d.outcome === 'finished'),
    figure: () => `${Math.round((finished / begun.length) * 100)}%`,
    estimate: () => rateFor(finished, begun, (d) => d.outcome === 'finished'),
    detail: () =>
      `${begun.length - finished} day${begun.length - finished === 1 ? '' : 's'} started and left partway.`,
  });
}

/**
 * Where an unfinished run tends to stop — the finding migration 0043 was
 * written to make possible.
 *
 * Counted only in days that began and did not finish; a day it never started
 * has no stopping point, and counting it as "stopped at step 1" would put the
 * blame on a step nobody reached.
 */
function stopPoint(run: RoutineRun): Finding {
  const { routine, days } = run;
  const stops = days.map((d) => d.stoppedAtStep).filter((s): s is number => s !== undefined);
  const counts = new Map<number, number>();
  for (const s of stops) counts.set(s, (counts.get(s) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];

  return finding({
    id: `routine-stop-${routine.id}`,
    figure: () => `Step ${top![0]}`,
    title: `${routine.name} — where it stops`,
    n: stops.length,
    gate: 'routineStopPoint',
    unit: 'unfinished runs',
    statement: () => {
      const [step, count] = top!;
      const title = routine.steps[step - 1]?.title;
      return `When it doesn't finish, it most often stops at step ${step}${
        title ? ` — ${title}` : ''
      } (${count} of ${stops.length} unfinished runs).`;
    },
    // The step's title is the user's own writing; a model gets its number only.
    modelStatement: () => {
      const [step, count] = top!;
      return `When it doesn't finish, it most often stops at step ${step} (${count} of ${stops.length} unfinished runs).`;
    },
    detail: () => `Median stopping point: step ${median(stops)} of ${routine.steps.length}.`,
  });
}

/**
 * Why it was skipped, from the reasons given (migration 0064), as counts.
 *
 * The habits' finding, for one routine, with the habits' caveat: a reason
 * exists only on a skip someone recorded and stopped to explain. The days it
 * went untouched carry none, so the tally describes the explained skips, not
 * the missed days — and the detail line says so. Counts, never a rate and
 * never a winner; a self-reported cause is "recorded as forgot", not "forgot".
 * A skip with no reason given is not `other`. The note stays out: it is the
 * person's own writing, and nothing here counts it.
 */
function skipReasons(run: RoutineRun): Finding {
  const { routine, days } = run;
  const skipped = days.filter((d) => d.outcome === 'skipped');
  const why = new Map((routine.skipLog ?? []).map((e) => [e.date, e.reason]));
  const reasons = skipped.map((d) => why.get(d.date)).filter((r): r is HabitSkipReason => !!r);
  const counts = new Map<HabitSkipReason, number>();
  for (const r of reasons) counts.set(r, (counts.get(r) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const unexplained = skipped.length - reasons.length;
  const skips = (n: number) => `${n} skip${n === 1 ? '' : 's'}`;

  return finding({
    id: `routine-skipreasons-${routine.id}`,
    title: `${routine.name} — why it was skipped`,
    n: reasons.length,
    // One recorded reason is one recorded reason. Nothing is being estimated.
    gate: 1,
    unit: 'skips with a reason',
    gap: () => `${skips(skipped.length)} in this window, none with a reason given.`,
    figure: () => `${reasons.length} of ${skipped.length}`,
    statement: () =>
      `Of ${skips(reasons.length)} with a reason: ${ranked
        .map(([reason, count]) => `${count} ${REASON_WORD[reason]}`)
        .join(', ')}.`,
    detail: () =>
      `${unexplained > 0 ? `${unexplained} more gave no reason. ` : ''}These are the days it was skipped and someone said why; days it went untouched carry no reason, so its missed days as a whole may look quite different.`,
  });
}

/**
 * What gets run in its place.
 *
 * Ungated on purpose, and the one finding here that is not a rate: a
 * substitution is a discrete recorded decision, not an estimate of a
 * proportion, so "replaced twice, both times by the ten-minute reset" is fully
 * supported by two observations. It is stated as a count and never as a rate,
 * which is what would have needed a gate.
 */
function substitutions(run: RoutineRun, all: Routine[]): Finding {
  const { routine, days } = run;
  const replaced = days.filter((d) => d.outcome === 'replaced');
  const counts = new Map<ID, number>();
  for (const d of replaced) {
    if (d.substituteId) counts.set(d.substituteId, (counts.get(d.substituteId) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);

  return finding({
    id: `routine-swaps-${routine.id}`,
    figure: () => `${replaced.length}×`,
    title: `${routine.name} — what runs instead`,
    n: replaced.length,
    // One recorded substitution is one substitution. Nothing is being estimated.
    gate: 1,
    unit: 'substitutions',
    statement: () => {
      const [id, count] = ranked[0]!;
      const name = all.find((r) => r.id === id)?.name ?? 'a routine since deleted';
      return `Replaced ${countWord(replaced.length)} in this window, most often by ${name} (${count}).`;
    },
    detail: () =>
      ranked.length > 1
        ? ranked
            .map(([id, c]) => `${all.find((r) => r.id === id)?.name ?? 'deleted'} ×${c}`)
            .join(', ')
        : 'Always the same stand-in.',
    // Routine names are the user's own writing; a model gets the counts only.
    modelStatement: () => {
      const [, count] = ranked[0]!;
      return `Replaced ${countWord(replaced.length)} in this window, most often by the same other routine (${count}).`;
    },
    modelDetail: () =>
      ranked.length > 1
        ? `${ranked.length} different routines ran in its place.`
        : 'Always the same stand-in.',
  });
}

// ── How long a run takes ─────────────────────────────────────────────────────

/** A step decided this soon after the previous one was ticked, not timed. */
export const BATCH_TICK_SECONDS = 15;
/** A gap this long inside a run is the routine left and come back to. */
const STEP_LEFT_MINUTES = 120;
/** A whole run longer than this was left open, not done slowly. */
const RUN_LEFT_MINUTES = 240;

export interface RunTiming {
  /** Start to last decision, on a finished day with a recorded start. */
  totalMinutes?: number;
  /** Time from the previous decision (or the start) to a step being completed. */
  steps: { stepId: ID; minutes: number }[];
  /** Decisions that came within seconds of the one before — ticked, not timed. */
  batchTicks: number;
}

/**
 * The clock behind one run, read off the step log's timestamps.
 *
 * ── What a step's time is, and what it is not ───────────────────────────────
 *
 * A step's duration is the gap between its decision and the one before it — or
 * the run's recorded start, for the first. Decisions are ordered by when they
 * were made, not by the step's position: a routine done out of order is still
 * a sequence of minutes.
 *
 * Three gaps are not durations, and are set aside rather than counted:
 *
 * - **a skipped step**, whose "duration" is the time it took to decide not to;
 * - **a batch tick** — under fifteen seconds after the previous decision. A
 *   person who does the whole routine and then ticks every step at the end
 *   produces one long gap and a row of zeros, and averaging those would report
 *   that four of five steps take no time at all;
 * - **a gap over two hours**, which is the routine abandoned and resumed.
 *
 * The whole run's length is the robust number of the two. Batch ticking breaks
 * the per-step times and leaves the total intact, since the total only needs
 * the start and the last decision — so the total is the claim, and the steps
 * are supporting detail, each stated only when it has six timed runs of its own.
 */
export function runTiming(routine: Routine, date: ISODateString): RunTiming {
  const start = startOn(routine.startLog, date);
  const decisions = (routine.stepLog ?? [])
    .filter((e) => e.date === date)
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const minutesBetween = (a: string, b: string) =>
    (new Date(b).getTime() - new Date(a).getTime()) / 60000;
  // Time the run was paused in the player is time nobody was doing a step, so
  // a step's minutes and the run's length leave it out.
  const activeMinutesBetween = (a: string, b: string) =>
    minutesBetween(a, b) -
    pausedWithin(start, new Date(a).getTime(), new Date(b).getTime()) / 60000;

  // A decision belongs to a batch when it sits within seconds of its neighbour
  // on either side. Both sides matter: the *first* tick of a batch carries all
  // the time that went before it, so counting it would credit the whole
  // routine to step one.
  const close = (a: string, b: string) => minutesBetween(a, b) * 60 < BATCH_TICK_SECONDS;
  const inBatch = decisions.map(
    (d, i) =>
      (i > 0 && close(decisions[i - 1]!.at, d.at)) ||
      (i < decisions.length - 1 && close(d.at, decisions[i + 1]!.at)),
  );

  const steps: RunTiming['steps'] = [];
  decisions.forEach((decision, i) => {
    const previous = i === 0 ? start?.at : decisions[i - 1]!.at;
    if (!previous || inBatch[i]) return;
    const gap = activeMinutesBetween(previous, decision.at);
    if (decision.status !== 'completed' || gap > STEP_LEFT_MINUTES || gap <= 0) return;
    steps.push({ stepId: decision.stepId, minutes: gap });
  });
  const batchTicks = inBatch.filter(Boolean).length;

  const finished = (routine.completedDates ?? []).includes(date);
  const last = decisions[decisions.length - 1];
  const total = finished && start && last ? activeMinutesBetween(start.at, last.at) : undefined;
  return {
    ...(total !== undefined && total > 0 && total <= RUN_LEFT_MINUTES && { totalMinutes: total }),
    steps,
    batchTicks,
  };
}

/** What the plan says a run takes: the routine's own figure, else its steps'. */
function plannedMinutes(routine: Routine): number | undefined {
  if (routine.durationMinutes) return routine.durationMinutes;
  const sum = routine.steps.reduce((total, step) => total + (step.durationMinutes ?? 0), 0);
  return sum > 0 ? sum : undefined;
}

/**
 * How long a finished run actually takes, against what the plan says.
 *
 * Median, with its order-statistic interval: run lengths are bounded below and
 * have a long right tail, and the one morning that took two hours should not
 * describe a typical one. The plan is the routine as it reads now — the start
 * log captures the planned clock time of each run, not its planned length.
 *
 * Per-step times go in the detail and name no "slowest step". Picking the
 * largest of six step medians is choosing a winner out of a field, and the
 * gap between planned and actual for each step says more than a ranking.
 */
function runLength(run: RoutineRun): Finding {
  const { routine, days } = run;
  const timings = days
    .filter((d) => d.outcome === 'finished')
    .map((d) => runTiming(routine, d.date));
  const totals = timings.map((t) => t.totalMinutes).filter((m): m is number => m !== undefined);
  const plan = plannedMinutes(routine);
  const batch = timings.reduce((sum, t) => sum + t.batchTicks, 0);

  return finding({
    id: `routine-length-${routine.id}`,
    figure: () => `${Math.round(median(totals))} min`,
    estimate: () => {
      const m = median(totals);
      const band = medianInterval(totals) ?? { low: m, high: m };
      return {
        value: m,
        low: band.low,
        high: band.high,
        min: 0,
        max: Math.max(plan ?? 0, band.high) * 1.25,
        unit: 'minutes' as const,
      };
    },
    title: `${routine.name} — how long it takes`,
    n: totals.length,
    gate: 'routineFinish',
    unit: 'timed finished runs',
    gap: () =>
      'A run is timed from its recorded start to the last step decided, on days it was finished.',
    statement: () => {
      const m = Math.round(median(totals));
      return plan
        ? `A finished run usually takes about ${minutesWord(m)}, against ${minutesWord(plan)} planned.`
        : `A finished run usually takes about ${minutesWord(m)}.`;
    },
    precision: () => {
      const band = medianInterval(totals);
      return band
        ? `Consistent with a typical run anywhere from ${minutesWord(Math.round(band.low))} to ${minutesWord(Math.round(band.high))}.`
        : `From ${totals.length} timed runs.`;
    },
    detail: () => stepDetail(routine, timings, batch, (step) => step.title),
    modelDetail: () => stepDetail(routine, timings, batch, (_, i) => `step ${i + 1}`),
  });
}

/**
 * Each step's usual time against its plan, for drawing — only steps with six
 * timed runs of their own, the same threshold the sentence uses.
 */
export function stepTimes(
  run: RoutineRun,
): { stepId: ID; title: string; planned?: number; usual: number; runs: number }[] {
  const timings = run.days
    .filter((d) => d.outcome === 'finished')
    .map((d) => runTiming(run.routine, d.date));
  return run.routine.steps.flatMap((step) => {
    const times = timings.flatMap((t) => t.steps.filter((s) => s.stepId === step.id));
    if (times.length < EVIDENCE_GATES.routineFinish) return [];
    return [
      {
        stepId: step.id,
        title: step.title,
        ...(step.durationMinutes && { planned: step.durationMinutes }),
        usual: Math.round(median(times.map((t) => t.minutes))),
        runs: times.length,
      },
    ];
  });
}

/** Each step with enough timed runs of its own, against its planned time. */
function stepDetail(
  routine: Routine,
  timings: RunTiming[],
  batchTicks: number,
  nameOf: (step: Routine['steps'][number], index: number) => string,
): string {
  const parts: string[] = [];
  routine.steps.forEach((step, i) => {
    const times = timings.flatMap((t) => t.steps.filter((s) => s.stepId === step.id));
    if (times.length < EVIDENCE_GATES.routineFinish) return;
    const m = Math.round(median(times.map((t) => t.minutes)));
    parts.push(
      `${nameOf(step, i)} usually ${minutesWord(m)}${
        step.durationMinutes ? ` (planned ${step.durationMinutes})` : ''
      }`,
    );
  });
  const steps = parts.length
    ? `${parts.join('; ')}.`
    : 'Too few timed runs of any one step to say how long it takes.';
  const ticks =
    batchTicks > 0
      ? ` ${batchTicks} step${batchTicks === 1 ? ' was' : 's were'} ticked within seconds of the one before and ${batchTicks === 1 ? 'is' : 'are'} not timed.`
      : '';
  return `${steps}${ticks}`;
}

// ── Each step, once a run began ──────────────────────────────────────────────

/**
 * How often each step was done on the runs that began.
 *
 * `stopPoint` names the one step an unfinished run most often stops at; this
 * says how every step fares, finished runs included — a step skipped on most
 * mornings that still finish is invisible to a stopping point, and it is
 * usually the more useful thing to know.
 *
 * Three outcomes, kept apart: done, skipped (a recorded decision — one at a
 * time, or all the non-essential steps at once on an essentials-only day), and
 * left undecided on a run that began and stopped before it. Only the first is
 * "done"; the split is in the detail.
 *
 * A step is counted from the first run it appears on in the step log, never
 * before. That one rule covers two different silences: runs from before the
 * step log existed (migration 0043), where every step is undecided because the
 * log is younger than the run, and runs from before the step was added to the
 * routine, where it is undecided because it did not exist. Counting either
 * would invent misses. The runs left out are counted and said.
 *
 * Gated like the finish rate, at `routineFinish`: the same denominator, runs
 * that began. In the routine's own step order, never ranked.
 */
export function stepRates(run: RoutineRun): Finding[] {
  const { routine } = run;
  const began = run.days.filter((d) => d.outcome === 'finished' || d.outcome === 'started');
  const log = routine.stepLog ?? [];
  const marksEssentials =
    routine.steps.some((s) => s.essential) && routine.steps.some((s) => !s.essential);

  return routine.steps.map((step) => {
    const own = log.filter((e) => e.stepId === step.id);
    const firstSeen = own.reduce<ISODateString | null>(
      (min, e) => (min === null || e.date < min ? e.date : min),
      null,
    );
    // Only runs on the step's own days: "Pack gym bag" on Mondays and
    // Wednesdays is not undone on a Friday.
    const runs =
      firstSeen === null ? [] : began.filter((d) => d.date >= firstSeen && isStepOn(step, d.date));
    const earlier = began.length - runs.length;
    const status = new Map<ISODateString, RoutineStepEvent['status']>(
      own.map((e) => [e.date, e.status]),
    );
    const done = runs.filter((d) => status.get(d.date) === 'completed').length;
    const skipped = runs.filter((d) => status.get(d.date) === 'skipped').length;
    const undecided = runs.length - done - skipped;
    const nEff = effectiveNOfSequence(
      runs.map((d) => (status.get(d.date) === 'completed' ? 1 : 0)),
    );

    return finding({
      id: `routine-step-${routine.id}-${step.id}`,
      title: step.title,
      n: runs.length,
      gate: 'routineFinish',
      unit: 'runs that began',
      gap: () =>
        firstSeen === null
          ? 'Not in the step log yet: a step is counted from the first run it is ticked or skipped on.'
          : 'Counted on runs that began, from the first one this step appears on.',
      statement: () => `Done on ${done} of ${runs.length} runs that began.`,
      figure: () => `${Math.round((done / runs.length) * 100)}%`,
      estimate: () => rateEstimate(done, runs.length, nEff),
      precision: () =>
        `Consistent with this step done on anywhere from ${percentRange(rateEstimate(done, runs.length, nEff))} of runs.`,
      detail: () => {
        const parts: string[] = [];
        const misses = [
          skipped > 0 ? `skipped on ${skipped}` : '',
          undecided > 0 ? `left undecided on ${undecided}` : '',
        ].filter(Boolean);
        if (misses.length > 0) {
          const line = misses.join(', ');
          parts.push(`${line.charAt(0).toUpperCase()}${line.slice(1)}.`);
        }
        if (marksEssentials) {
          parts.push(
            step.essential
              ? 'Marked essential, so it stays on an essentials-only day.'
              : 'Not marked essential, so an essentials-only day skips it.',
          );
        }
        if (earlier > 0) {
          parts.push(
            `${earlier} earlier run${earlier === 1 ? ' is' : 's are'} left out, from before this step first appears in the log.`,
          );
        }
        return parts.join(' ');
      },
    });
  });
}

/**
 * The interval behind a run rate, on the effective number of days.
 *
 * A routine's days are the most strongly carried-over series in the app —
 * mornings go well in runs and badly in runs — so the naive interval on a month
 * of them is the one most likely to read as precise when it is not.
 *
 * Neighbours are consecutive days *of the routine's schedule*. Paired on the
 * calendar, a Monday–Wednesday–Friday routine had no neighbours at all and the
 * correction never applied.
 */
function effectiveDays(days: RoutineDay[], counts: (day: RoutineDay) => boolean): number {
  return effectiveNOfSequence(days.map((d) => (counts(d) ? 1 : 0)));
}

function rateFor(hits: number, days: RoutineDay[], counts: (day: RoutineDay) => boolean) {
  return rateEstimate(hits, days.length, effectiveDays(days, counts));
}

function ratePrecision(
  hits: number,
  days: RoutineDay[],
  counts: (day: RoutineDay) => boolean,
): string {
  const nEff = effectiveDays(days, counts);
  const band = percentRange(rateFor(hits, days, counts));
  const carryOver =
    nEff < days.length * 0.9
      ? ` These days carry about ${Math.round(nEff)} days' worth of independent evidence — good runs and bad ones come in stretches.`
      : '';
  return `Consistent with a rate anywhere from ${band}.${carryOver}`;
}

/** "18 minutes late", "6 minutes early", "the planned time". */
function driftWord(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded === 0) return 'the planned time';
  return rounded > 0 ? `${minutesWord(rounded)} late` : `${minutesWord(-rounded)} early`;
}

// ── Small shared arithmetic ──────────────────────────────────────────────────

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2) : sorted[mid]!;
}

function minutesWord(n: number): string {
  return n === 1 ? '1 minute' : `${n} minutes`;
}

function countWord(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
}
