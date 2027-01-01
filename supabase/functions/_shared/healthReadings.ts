// Turns what Health Auto Export sends into LifeOS's days (docs/health.md).
//
// The format is the app's "JSON, version 2":
// https://help.healthyapps.dev/en/health-auto-export/export-format/health-metrics
// It documents the shape but not the name of every metric, so each has the
// names it could reasonably carry, and a name nobody here knows is reported
// back rather than dropped in silence.
//
// Free of Deno APIs: the app's Jest suite runs it (src/services/healthIn.test.ts).

import type { HealthMetric, HealthMetrics, HealthWorkout } from '../../../src/types/index.ts';

export interface IncomingDay {
  date: string;
  /** Totals: a day's only ever grows, so the larger of two sendings stands. */
  sums: HealthMetrics;
  /** Averages and single measurements: the newer replaces the older. */
  latest: HealthMetrics;
  /** One night, kept together. */
  sleep: HealthMetrics;
  workouts: HealthWorkout[];
}

interface Point {
  qty?: unknown;
  Avg?: unknown;
  date?: unknown;
  source?: unknown;
  [field: string]: unknown;
}

type Combine = 'sum' | 'mean' | 'last';

const KNOWN: Record<string, [HealthMetric, Combine]> = {
  step_count: ['steps', 'sum'],
  steps: ['steps', 'sum'],
  walking_running_distance: ['distance', 'sum'],
  flights_climbed: ['flights', 'sum'],
  active_energy: ['activeEnergy', 'sum'],
  active_energy_burned: ['activeEnergy', 'sum'],
  basal_energy_burned: ['restingEnergy', 'sum'],
  resting_energy: ['restingEnergy', 'sum'],
  apple_exercise_time: ['exercise', 'sum'],
  exercise_time: ['exercise', 'sum'],
  apple_stand_hour: ['standHours', 'sum'],
  stand_hour: ['standHours', 'sum'],
  time_in_daylight: ['daylight', 'sum'],
  mindful_minutes: ['mindful', 'sum'],
  mindful_session: ['mindful', 'sum'],
  resting_heart_rate: ['restingHeartRate', 'mean'],
  heart_rate: ['heartRate', 'mean'],
  walking_heart_rate_average: ['walkingHeartRate', 'mean'],
  heart_rate_variability: ['heartRateVariability', 'mean'],
  heart_rate_variability_sdnn: ['heartRateVariability', 'mean'],
  respiratory_rate: ['respiratoryRate', 'mean'],
  blood_oxygen_saturation: ['bloodOxygen', 'mean'],
  blood_oxygen: ['bloodOxygen', 'mean'],
  oxygen_saturation: ['bloodOxygen', 'mean'],
  apple_sleeping_wrist_temperature: ['wristTemperature', 'mean'],
  sleeping_wrist_temperature: ['wristTemperature', 'mean'],
  wrist_temperature: ['wristTemperature', 'mean'],
  vo2_max: ['cardioFitness', 'last'],
  cardio_fitness: ['cardioFitness', 'last'],
  weight_body_mass: ['weight', 'last'],
  weight_and_body_mass: ['weight', 'last'],
  body_mass: ['weight', 'last'],
  weight: ['weight', 'last'],
};

/** Into km, kcal, minutes, kg, °C and percent. Anything else is as it should be. */
function convert(value: number, units: string, metric: HealthMetric): number {
  const unit = units.toLowerCase();
  if (metric === 'bloodOxygen') return value <= 1 ? value * 100 : value;
  if (unit === 'mi') return value * 1.609344;
  if (unit === 'm' && metric === 'distance') return value / 1000;
  if (unit === 'kj') return value / 4.184;
  if (unit === 'lb' || unit === 'lbs') return value * 0.45359237;
  if (unit === 'degf' || unit === '°f') return ((value - 32) * 5) / 9;
  if (metric === 'exercise' || metric === 'daylight' || metric === 'mindful') {
    if (unit === 'hr' || unit === 'h') return value * 60;
    if (unit === 's' || unit === 'sec') return value / 60;
  }
  return value;
}

const round = (value: number) => Math.round(value * 100) / 100;

const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

interface Moment {
  date: string;
  hour: number;
  minute: number;
}

/** "2024-02-06 14:30:00 -0800" as the clock on the wall read it. The offset is
 *  the person's own, so the day is the one they were in. A phone on a 12-hour
 *  clock can write "2:30:00 PM" in the same place. */
function moment(value: unknown): Moment | null {
  const at = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([ap])?/i.exec(
    typeof value === 'string' ? value : '',
  );
  if (!at) return null;
  let hour = Number(at[2]);
  const half = at[4]?.toLowerCase();
  if (half) hour = (hour % 12) + (half === 'p' ? 12 : 0);
  return { date: at[1]!, hour, minute: Number(at[3]) };
}

/** Minutes from the start of `day`; before it is negative. */
function minuteOf(at: Moment, day: string): number {
  const days = (Date.parse(`${at.date}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000;
  return days * 1440 + at.hour * 60 + at.minute;
}

const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * A day's total, when a phone and a watch may both have counted the same walk.
 *
 * Added up per source within each hour, the larger source taken, the hours
 * added together. One figure for the whole day, which is how the app sends it
 * when asked to summarise, passes through unchanged.
 */
function total(points: { at: Moment; value: number; source: string }[]): number {
  const hours = new Map<number, Map<string, number>>();
  for (const { at, value, source } of points) {
    const sources = hours.get(at.hour) ?? new Map<string, number>();
    sources.set(source, (sources.get(source) ?? 0) + value);
    hours.set(at.hour, sources);
  }
  return [...hours.values()].reduce((sum, sources) => sum + Math.max(...sources.values()), 0);
}

const STAGES: Record<string, 'core' | 'deep' | 'rem' | 'awake'> = {
  core: 'core',
  deep: 'deep',
  rem: 'rem',
  awake: 'awake',
};

interface Stretch {
  stage: string;
  from: number;
  to: number;
}

/** Up for longer than this and what follows is another sleep, not the night. */
const NIGHT_GAP_MINUTES = 120;

/** The longest sleep of the day, so an afternoon nap does not become a night
 *  that ended at three. */
function mainSleep(stretches: Stretch[]): HealthMetrics {
  const asleep = stretches.filter((s) => s.stage !== 'awake').sort((a, b) => a.from - b.from);
  let best: HealthMetrics = {};
  let sleep: Stretch[] = [];
  const close = () => {
    const length = (of: Stretch[]) => of.reduce((sum, s) => sum + s.to - s.from, 0);
    const bedtime = Math.min(...sleep.map((s) => s.from));
    const wakeTime = Math.max(...sleep.map((s) => s.to));
    if (length(sleep) <= (best.asleep ?? 0)) return;
    best = { asleep: length(sleep), bedtime, wakeTime };
    for (const [stage, key] of Object.entries(STAGES)) {
      const of = stretches.filter(
        (s) => s.stage === stage && s.from >= bedtime && s.to <= wakeTime,
      );
      if (of.length > 0) best[key] = length(of);
    }
  };
  for (const stretch of asleep) {
    const until = Math.max(...sleep.map((s) => s.to));
    if (sleep.length > 0 && stretch.from - until > NIGHT_GAP_MINUTES) {
      close();
      sleep = [];
    }
    sleep.push(stretch);
  }
  if (sleep.length > 0) close();
  return best;
}

/** Nights, either as the app sums them up or as separate stages. */
function nights(points: Point[], units: string): Map<string, HealthMetrics> {
  const perUnit = /^min/i.test(units) ? 1 : 60;
  const found = new Map<string, HealthMetrics>();
  const keep = (day: string, night: HealthMetrics) => {
    // Two apps can each have recorded a night. The fuller record is kept whole:
    // parts of two would describe a night nobody had.
    if ((night.asleep ?? 0) > (found.get(day)?.asleep ?? 0)) found.set(day, night);
  };

  const staged = new Map<string, { day: string; stretches: Stretch[] }>();
  for (const point of points) {
    const minutes = (value: unknown) => (number(value) ?? 0) * perUnit;
    const stage = typeof point.value === 'string' ? point.value.toLowerCase() : null;

    if (stage === null) {
      const woke = moment(point.sleepEnd);
      const day = woke?.date ?? moment(point.date)?.date;
      if (!day) continue;
      const parts =
        minutes(point.asleep) + minutes(point.core) + minutes(point.deep) + minutes(point.rem);
      const slept = moment(point.sleepStart);
      keep(day, {
        asleep: round(minutes(point.totalSleep) || parts),
        ...(minutes(point.deep) > 0 && { deep: round(minutes(point.deep)) }),
        ...(minutes(point.rem) > 0 && { rem: round(minutes(point.rem)) }),
        ...(minutes(point.core) > 0 && { core: round(minutes(point.core)) }),
        ...(minutes(point.awake) > 0 && { awake: round(minutes(point.awake)) }),
        ...(slept && { bedtime: minuteOf(slept, day) }),
        ...(woke && { wakeTime: minuteOf(woke, day) }),
      });
      continue;
    }

    const from = moment(point.start ?? point.startDate);
    const to = moment(point.end ?? point.endDate);
    if (!from || !to || stage === 'in bed' || stage === 'inbed') continue;
    // A stretch that ends in the evening is the start of the next day's night.
    const day = to.hour >= 18 ? nextDay(to.date) : to.date;
    const key = `${day} ${String(point.source ?? '')}`;
    const entry = staged.get(key) ?? { day, stretches: [] };
    entry.stretches.push({ stage, from: minuteOf(from, day), to: minuteOf(to, day) });
    staged.set(key, entry);
  }
  for (const { day, stretches } of staged.values()) keep(day, mainSleep(stretches));
  return found;
}

function workout(raw: unknown): { date: string; workout: HealthWorkout } | null {
  const w = (raw ?? {}) as Record<string, unknown>;
  const from = moment(w.start);
  if (!from || typeof w.name !== 'string') return null;
  const to = moment(w.end);
  const seconds = number(w.duration);
  const minutes =
    seconds !== null ? seconds / 60 : to ? minuteOf(to, from.date) - minuteOf(from, from.date) : 0;
  if (minutes <= 0) return null;
  const amount = (value: unknown, metric: HealthMetric) => {
    const { qty, units } = (value ?? {}) as { qty?: unknown; units?: unknown };
    const found = number(qty);
    return found ? round(convert(found, String(units ?? ''), metric)) : undefined;
  };
  const kcal = amount(w.activeEnergyBurned ?? w.activeEnergy, 'activeEnergy');
  const km = amount(w.distance, 'distance');
  const start = `${String(from.hour).padStart(2, '0')}:${String(from.minute).padStart(2, '0')}`;
  return {
    date: from.date,
    workout: {
      id: typeof w.id === 'string' ? w.id : `${from.date} ${start} ${w.name}`,
      name: w.name.slice(0, 60),
      start,
      minutes: round(minutes),
      ...(kcal && { kcal }),
      ...(km && { km }),
    },
  };
}

export interface HealthExport {
  days: IncomingDay[];
  /** Metrics nobody here knows. Null when it carried no metrics at all: workouts
   *  are sent on their own, and say nothing about the rest. */
  skipped: string[] | null;
}

/** Null when the body is not an export at all. */
export function readHealthExport(body: unknown): HealthExport | null {
  const data = (body as { data?: unknown } | null)?.data as
    { metrics?: unknown; workouts?: unknown } | undefined;
  if (!data || typeof data !== 'object') return null;

  const days = new Map<string, IncomingDay>();
  const dayOf = (date: string) => {
    const day = days.get(date) ?? { date, sums: {}, latest: {}, sleep: {}, workouts: [] };
    days.set(date, day);
    return day;
  };
  const skipped = new Set<string>();

  const metrics = Array.isArray(data.metrics) ? data.metrics : [];
  for (const raw of metrics) {
    const metric = (raw ?? {}) as { name?: unknown; units?: unknown; data?: unknown };
    const name = String(metric.name ?? '').toLowerCase();
    const units = String(metric.units ?? '');
    const points = (Array.isArray(metric.data) ? metric.data : []) as Point[];

    if (name === 'sleep_analysis') {
      for (const [date, night] of nights(points, units)) dayOf(date).sleep = night;
      continue;
    }
    const known = KNOWN[name];
    if (!known) {
      if (name) skipped.add(name.slice(0, 60));
      continue;
    }
    const [key, combine] = known;

    const byDay = new Map<string, { at: Moment; value: number; source: string }[]>();
    for (const point of points) {
      const at = moment(point?.date);
      const value = number(point?.qty ?? point?.Avg);
      if (!at || value === null) continue;
      const list = byDay.get(at.date) ?? [];
      list.push({ at, value: convert(value, units, key), source: String(point.source ?? '') });
      byDay.set(at.date, list);
    }
    for (const [date, list] of byDay) {
      if (combine === 'sum') dayOf(date).sums[key] = round(total(list));
      else if (combine === 'last') dayOf(date).latest[key] = round(list[list.length - 1]!.value);
      else dayOf(date).latest[key] = round(list.reduce((sum, p) => sum + p.value, 0) / list.length);
    }
  }

  for (const raw of Array.isArray(data.workouts) ? data.workouts : []) {
    const found = workout(raw);
    if (found) dayOf(found.date).workouts.push(found.workout);
  }

  return {
    days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    skipped: metrics.length > 0 ? [...skipped].sort() : null,
  };
}
