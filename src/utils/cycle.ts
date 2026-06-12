import type { CyclePhase, ISODateString, PeriodEntry } from '@/types';
import { addDays, daysBetween, todayISO } from './date';

/**
 * Cycle engine — pure, deterministic derivations from a list of logged periods.
 * Drives phase awareness ("where am I in my cycle"), prediction ("when's the
 * next one / am I fertile"), and grace ("be gentler with yourself now").
 *
 * Everything is an *estimate* from the user's own history (calendar method) and
 * stays low-confidence until a couple of cycles are logged — the UI surfaces a
 * caveat that this is not contraception or a medical tool.
 */

export type GraceLevel = 'none' | 'gentle' | 'extra';

const DEFAULT_CYCLE = 28; // days, until the user's own average is known
const DEFAULT_PERIOD = 5; // days
const LUTEAL_LENGTH = 14; // days from ovulation to next period (held ~constant)
const RECENT_CYCLES = 6; // average over the most recent N cycles for responsiveness

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Periods sorted newest-first by start date. */
export function sortedPeriods(entries: PeriodEntry[]): PeriodEntry[] {
  return [...entries].sort((a, b) => (a.startDate < b.startDate ? 1 : a.startDate > b.startDate ? -1 : 0));
}

/** Mean gap between consecutive period starts (most recent cycles), clamped to a sane range. */
export function averageCycleLength(entries: PeriodEntry[]): number {
  const starts = sortedPeriods(entries).map((e) => e.startDate); // newest-first
  if (starts.length < 2) return DEFAULT_CYCLE;
  const gaps: number[] = [];
  for (let i = 0; i < starts.length - 1 && gaps.length < RECENT_CYCLES; i++) {
    gaps.push(daysBetween(starts[i + 1]!, starts[i]!)); // older → newer = positive
  }
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  return clamp(Math.round(mean), 21, 40);
}

/** Mean length of completed (ended) periods, clamped; default until data exists. */
export function averagePeriodLength(entries: PeriodEntry[]): number {
  const lengths = entries
    .filter((e) => e.endDate)
    .map((e) => daysBetween(e.startDate, e.endDate!) + 1)
    .filter((n) => n > 0 && n < 15);
  if (lengths.length === 0) return DEFAULT_PERIOD;
  return clamp(Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length), 2, 10);
}

/** The number of *completed* cycles logged — confidence grows with this. */
export function cyclesLogged(entries: PeriodEntry[]): number {
  return Math.max(0, entries.length - 1);
}

/**
 * Which phase a given cycle day falls in, given the user's averages:
 *   menstrual → follicular → ovulatory → luteal.
 * Ovulation is anchored ~14 days before the *next* period (luteal phase is the
 * stable part), so the follicular phase absorbs cycle-length variation.
 */
export function phaseForCycleDay(cycleDay: number, avgCycle: number, periodLength: number): CyclePhase {
  const ovulationDay = avgCycle - LUTEAL_LENGTH; // 1-indexed cycle day of ovulation
  if (cycleDay <= periodLength) return 'menstrual';
  if (cycleDay >= ovulationDay - 1 && cycleDay <= ovulationDay + 1) return 'ovulatory';
  if (cycleDay < ovulationDay - 1) return 'follicular';
  return 'luteal';
}

function graceFor(phase: CyclePhase, daysUntilNext: number | null): GraceLevel {
  if (phase === 'menstrual') return 'extra';
  // Late luteal (PMS window) — a few days before the next period is due.
  if (phase === 'luteal' && daysUntilNext != null && daysUntilNext <= 3) return 'gentle';
  return 'none';
}

export interface CycleStatus {
  hasData: boolean;
  cyclesLogged: number;
  /** True once at least two cycles are logged — predictions before this are rough. */
  confident: boolean;
  avgCycleLength: number;
  avgPeriodLength: number;
  lastStart: ISODateString | null;
  /** 1-indexed day within the current cycle. */
  cycleDay: number | null;
  phase: CyclePhase | null;
  /** Currently within the menstrual phase. */
  isOnPeriod: boolean;
  /** Last logged period has no end date yet. */
  isOngoing: boolean;
  nextStart: ISODateString | null;
  /** Days until the next predicted period; negative = overdue. */
  daysUntilNext: number | null;
  ovulation: ISODateString | null;
  fertileWindow: { start: ISODateString; end: ISODateString } | null;
  graceLevel: GraceLevel;
}

/**
 * The single snapshot the UI consumes. Safe on empty input (returns hasData:
 * false), and degrades to sane defaults (28-day cycle, 5-day period) before the
 * user has logged enough to personalise.
 */
export function cycleStatus(entries: PeriodEntry[], today: ISODateString = todayISO()): CycleStatus {
  const sorted = sortedPeriods(entries);
  const last = sorted[0] ?? null;

  const avgCycleLength = averageCycleLength(entries);
  const avgPeriodLength = averagePeriodLength(entries);

  if (!last) {
    return {
      hasData: false,
      cyclesLogged: 0,
      confident: false,
      avgCycleLength,
      avgPeriodLength,
      lastStart: null,
      cycleDay: null,
      phase: null,
      isOnPeriod: false,
      isOngoing: false,
      nextStart: null,
      daysUntilNext: null,
      ovulation: null,
      fertileWindow: null,
      graceLevel: 'none',
    };
  }

  // Guard against a future-dated last entry; cycle day is at least 1.
  const cycleDay = Math.max(1, daysBetween(last.startDate, today) + 1);
  const nextStart = addDays(last.startDate, avgCycleLength);
  const daysUntilNext = daysBetween(today, nextStart);
  const ovulation = addDays(nextStart, -LUTEAL_LENGTH);
  const fertileWindow = { start: addDays(ovulation, -5), end: addDays(ovulation, 1) };
  const phase = phaseForCycleDay(cycleDay, avgCycleLength, avgPeriodLength);

  return {
    hasData: true,
    cyclesLogged: cyclesLogged(entries),
    confident: cyclesLogged(entries) >= 2,
    avgCycleLength,
    avgPeriodLength,
    lastStart: last.startDate,
    cycleDay,
    phase,
    isOnPeriod: phase === 'menstrual',
    isOngoing: !last.endDate,
    nextStart,
    daysUntilNext,
    ovulation,
    fertileWindow,
    graceLevel: graceFor(phase, daysUntilNext),
  };
}
