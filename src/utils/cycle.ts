import type { CyclePhase, ISODateString, PeriodEntry, WellnessCheckIn } from '@/types';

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
  return [...entries].sort((a, b) =>
    a.startDate < b.startDate ? 1 : a.startDate > b.startDate ? -1 : 0,
  );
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
export function phaseForCycleDay(
  cycleDay: number,
  avgCycle: number,
  periodLength: number,
): CyclePhase {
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
export function cycleStatus(
  entries: PeriodEntry[],
  today: ISODateString = todayISO(),
): CycleStatus {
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
    // "On period" is true only when the most recent period is still ongoing
    // (either no end date logged, or the end date hasn't passed yet). Without
    // this, a user whose period ended a while ago would still be shown as
    // "on period" whenever their calculated cycleDay landed in menstrual range.
    isOnPeriod: phase === 'menstrual' && (!last.endDate || last.endDate >= today),
    isOngoing: !last.endDate && cycleDay <= avgPeriodLength,
    nextStart,
    daysUntilNext,
    ovulation,
    fertileWindow,
    graceLevel: graceFor(phase, daysUntilNext),
  };
}

// ── Cycle × wellness (Phase 2) ───────────────────────────────────────────────

/**
 * Which phase a *past* date fell in, based on the cycle it belongs to. Returns
 * null if the date predates all logged periods, or sits in a gap too large to
 * attribute confidently (e.g. an unlogged cycle) — so correlations never get
 * polluted by guesswork.
 */
export function phaseOnDate(
  date: ISODateString,
  periods: PeriodEntry[],
  avgCycle: number,
  avgPeriod: number,
): CyclePhase | null {
  const starts = sortedPeriods(periods).map((p) => p.startDate); // newest-first
  let start: ISODateString | null = null;
  for (const s of starts) {
    if (s <= date) {
      start = s;
      break;
    }
  }
  if (!start) return null;
  const cycleDay = daysBetween(start, date) + 1;
  if (cycleDay < 1 || cycleDay > avgCycle + 10) return null; // unloggable gap
  return phaseForCycleDay(cycleDay, avgCycle, avgPeriod);
}

export interface PhaseWellness {
  phase: CyclePhase;
  days: number; // check-ins attributed to this phase
  mood: number | null;
  energy: number | null;
  stress: number | null;
}

/** Average mood/energy/stress for the check-ins that fall in each cycle phase. */
export function phaseWellnessStats(
  periods: PeriodEntry[],
  checkIns: WellnessCheckIn[],
): PhaseWellness[] {
  const avgCycle = averageCycleLength(periods);
  const avgPeriod = averagePeriodLength(periods);
  const order: CyclePhase[] = ['menstrual', 'follicular', 'ovulatory', 'luteal'];
  const buckets: Record<CyclePhase, { mood: number[]; energy: number[]; stress: number[] }> = {
    menstrual: { mood: [], energy: [], stress: [] },
    follicular: { mood: [], energy: [], stress: [] },
    ovulatory: { mood: [], energy: [], stress: [] },
    luteal: { mood: [], energy: [], stress: [] },
  };
  for (const c of checkIns) {
    const phase = phaseOnDate(c.date, periods, avgCycle, avgPeriod);
    if (!phase) continue;
    buckets[phase].mood.push(c.mood);
    buckets[phase].energy.push(c.energy);
    buckets[phase].stress.push(c.stress);
  }
  const mean = (a: number[]): number | null =>
    a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  return order.map((phase) => ({
    phase,
    days: buckets[phase].mood.length,
    mood: mean(buckets[phase].mood),
    energy: mean(buckets[phase].energy),
    stress: mean(buckets[phase].stress),
  }));
}

export interface CycleInsight {
  id: string;
  text: string;
  detail: string;
}

/**
 * Plain-language patterns connecting cycle phase to how you've felt — using the
 * mood/energy/stress you already log. Only emits when a phase differs from
 * another by a meaningful margin (≥1 on the 1–10 scale) and each compared phase
 * has at least a few check-ins, so it stays honest rather than noisy.
 */
export function cyclePhaseInsights(
  periods: PeriodEntry[],
  checkIns: WellnessCheckIn[],
): CycleInsight[] {
  const stats = phaseWellnessStats(periods, checkIns).filter((s) => s.days >= 3);
  if (stats.length < 2) return [];
  const out: CycleInsight[] = [];
  const MARGIN = 1.0;

  const lowest = (key: 'mood' | 'energy') => {
    const have = stats.filter((s) => s[key] != null);
    if (have.length < 2) return null;
    const sorted = [...have].sort((a, b) => (a[key] as number) - (b[key] as number));
    const lo = sorted[0]!;
    const hi = sorted[sorted.length - 1]!;
    return (hi[key] as number) - (lo[key] as number) >= MARGIN ? { lo, hi } : null;
  };

  const energy = lowest('energy');
  if (energy) {
    out.push({
      id: 'cycle-energy',
      text: `Your energy tends to be lowest in your ${energy.lo.phase} phase.`,
      detail: `Avg ${(energy.lo.energy as number).toFixed(1)} vs ${(energy.hi.energy as number).toFixed(1)} in your ${energy.hi.phase} phase.`,
    });
  }
  const mood = lowest('mood');
  if (mood) {
    out.push({
      id: 'cycle-mood',
      text: `Your mood tends to dip in your ${mood.lo.phase} phase.`,
      detail: `Avg ${(mood.lo.mood as number).toFixed(1)} vs ${(mood.hi.mood as number).toFixed(1)} in your ${mood.hi.phase} phase.`,
    });
  }
  const withStress = stats.filter((s) => s.stress != null);
  if (withStress.length >= 2) {
    const sorted = [...withStress].sort((a, b) => (b.stress as number) - (a.stress as number));
    const hi = sorted[0]!;
    const lo = sorted[sorted.length - 1]!;
    if ((hi.stress as number) - (lo.stress as number) >= MARGIN) {
      out.push({
        id: 'cycle-stress',
        text: `Stress tends to run highest in your ${hi.phase} phase.`,
        detail: `Avg ${(hi.stress as number).toFixed(1)} vs ${(lo.stress as number).toFixed(1)} in your ${lo.phase} phase.`,
      });
    }
  }
  return out;
}

/** Most frequently logged symptoms across periods, commonest first. */
export function topSymptoms(periods: PeriodEntry[], limit = 4): { id: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of periods) for (const s of p.symptoms) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts.entries()]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export interface CycleRegularity {
  /** ± days — rounded standard deviation of recent cycle lengths. */
  variability: number | null;
  label: 'regular' | 'somewhat' | 'irregular' | null;
}

/** How consistent your cycle lengths are — needs ≥3 periods to judge. */
export function cycleRegularity(periods: PeriodEntry[]): CycleRegularity {
  const starts = sortedPeriods(periods).map((p) => p.startDate); // newest-first
  const gaps: number[] = [];
  for (let i = 0; i < starts.length - 1 && gaps.length < RECENT_CYCLES; i++) {
    gaps.push(daysBetween(starts[i + 1]!, starts[i]!));
  }
  if (gaps.length < 2) return { variability: null, label: null };
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const stdev = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
  const label = stdev <= 2 ? 'regular' : stdev <= 5 ? 'somewhat' : 'irregular';
  return { variability: Math.round(stdev), label };
}
