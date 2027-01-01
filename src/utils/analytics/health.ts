import type { HealthDay, HealthMetric, ISODateString } from '@/types';

import { addDays, formatDuration, todayISO } from '../date';
import { effectiveNOfSeries, type Estimated, mean } from './estimate';
import { EVIDENCE_GATES } from './gate';

/**
 * Apple Health's figures, one at a time.
 *
 * Measured rather than answered, but held to the same rules as the rest of
 * Analytics (docs/ANALYTICS-PLAN.md): an average waits for enough days, it
 * carries its range, and no two of these are ever set against each other or
 * against a mood. No goals either. Apple's rings have those.
 */

type Kind = 'duration' | 'clock' | 'count' | 'number';

interface MetricInfo {
  label: string;
  kind: Kind;
  unit?: string;
  digits?: number;
  /** Builds up through the day, so today's is not comparable yet. */
  buildsUp?: boolean;
}

const METRICS: Record<HealthMetric, MetricInfo> = {
  asleep: { label: 'Time asleep', kind: 'duration' },
  deep: { label: 'Deep sleep', kind: 'duration' },
  rem: { label: 'REM sleep', kind: 'duration' },
  core: { label: 'Core sleep', kind: 'duration' },
  awake: { label: 'Awake in the night', kind: 'duration' },
  bedtime: { label: 'Fell asleep', kind: 'clock' },
  wakeTime: { label: 'Woke up', kind: 'clock' },
  steps: { label: 'Steps', kind: 'count', buildsUp: true },
  distance: { label: 'Walking and running', kind: 'number', unit: 'km', digits: 1, buildsUp: true },
  flights: { label: 'Flights climbed', kind: 'count', buildsUp: true },
  activeEnergy: { label: 'Active energy', kind: 'count', unit: 'kcal', buildsUp: true },
  restingEnergy: { label: 'Resting energy', kind: 'count', unit: 'kcal', buildsUp: true },
  exercise: { label: 'Exercise', kind: 'duration', buildsUp: true },
  standHours: { label: 'Hours with standing', kind: 'number', digits: 1, buildsUp: true },
  daylight: { label: 'Time in daylight', kind: 'duration', buildsUp: true },
  mindful: { label: 'Mindful minutes', kind: 'duration', buildsUp: true },
  restingHeartRate: { label: 'Resting heart rate', kind: 'count', unit: 'bpm' },
  heartRate: { label: 'Heart rate through the day', kind: 'count', unit: 'bpm', buildsUp: true },
  walkingHeartRate: { label: 'Walking heart rate', kind: 'count', unit: 'bpm', buildsUp: true },
  heartRateVariability: { label: 'Heart rate variability', kind: 'count', unit: 'ms' },
  respiratoryRate: { label: 'Breathing rate', kind: 'number', unit: 'a minute', digits: 1 },
  bloodOxygen: { label: 'Blood oxygen', kind: 'number', unit: '%', digits: 1 },
  wristTemperature: { label: 'Wrist temperature', kind: 'number', unit: '°C', digits: 1 },
  cardioFitness: { label: 'Cardio fitness (VO₂ max)', kind: 'number', digits: 1 },
  weight: { label: 'Weight', kind: 'number', unit: 'kg', digits: 1 },
};

/** The order they are read in. The first of each that has data leads. */
export const HEALTH_GROUPS: { label: string; metrics: HealthMetric[] }[] = [
  {
    label: 'Sleep',
    metrics: ['asleep', 'bedtime', 'wakeTime', 'deep', 'rem', 'core', 'awake'],
  },
  {
    label: 'Movement',
    metrics: [
      'steps',
      'distance',
      'exercise',
      'activeEnergy',
      'flights',
      'standHours',
      'daylight',
      'restingEnergy',
    ],
  },
  {
    label: 'Heart and breathing',
    metrics: [
      'restingHeartRate',
      'heartRateVariability',
      'heartRate',
      'walkingHeartRate',
      'cardioFitness',
      'respiratoryRate',
      'bloodOxygen',
    ],
  },
  { label: 'Body and mind', metrics: ['weight', 'wristTemperature', 'mindful'] },
];

export const healthLabel = (metric: HealthMetric) => METRICS[metric].label;

/** Minutes from a day's midnight as a clock time: -50 is 23:10. */
function clock(minutes: number): string {
  const whole = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

export function formatHealth(metric: HealthMetric, value: number): string {
  const { kind, unit, digits = 0 } = METRICS[metric];
  if (kind === 'clock') return clock(value);
  if (kind === 'duration') return formatDuration(Math.round(value)) || '0m';
  const figure = value.toLocaleString(undefined, {
    minimumFractionDigits: kind === 'number' ? digits : 0,
    maximumFractionDigits: digits,
  });
  if (!unit) return figure;
  return unit === '%' ? `${figure}%` : `${figure} ${unit}`;
}

export interface HealthSeries {
  metric: HealthMetric;
  values: (number | null)[];
  labels: string[];
  /** Days in the window with a reading. */
  n: number;
  lowest: number | null;
  highest: number | null;
  /** Null until there are `needed` days. */
  average: Estimated | null;
  needed: number;
}

/** One figure across the window, a day at a time. */
export function buildHealthSeries(
  days: Record<ISODateString, HealthDay>,
  metric: HealthMetric,
  windowDays: number,
  today: ISODateString = todayISO(),
): HealthSeries {
  const info = METRICS[metric];
  const last = info.buildsUp ? addDays(today, -1) : today;
  const dates = Array.from({ length: windowDays }, (_, i) => addDays(last, i - windowDays + 1));
  const readings = dates.flatMap((date) => {
    const value = days[date]?.metrics[metric];
    return value === undefined ? [] : [{ date, value }];
  });
  const found = readings.map((r) => r.value);
  // A usual clock time waits as long here as a habit's does.
  const needed = info.kind === 'clock' ? EVIDENCE_GATES.completionTime : EVIDENCE_GATES.mean;
  return {
    metric,
    values: dates.map((date) => days[date]?.metrics[metric] ?? null),
    labels: dates.map((date, i) =>
      i === 0 || i === dates.length - 1 || i === Math.floor(dates.length / 2)
        ? date.slice(5).replace('-', '/')
        : '',
    ),
    n: found.length,
    lowest: found.length > 0 ? Math.min(...found) : null,
    highest: found.length > 0 ? Math.max(...found) : null,
    average: found.length >= needed ? mean(found, effectiveNOfSeries(readings)) : null,
    needed,
  };
}

export interface WorkoutTally {
  name: string;
  count: number;
  minutes: number;
}

/** What kinds of workout, how often and for how long, most often first. */
export function tallyWorkouts(
  days: Record<ISODateString, HealthDay>,
  windowDays: number,
  today: ISODateString = todayISO(),
): WorkoutTally[] {
  const from = addDays(today, 1 - windowDays);
  const byName = new Map<string, WorkoutTally>();
  for (const day of Object.values(days)) {
    if (day.date < from || day.date > today) continue;
    for (const { name, minutes } of day.workouts) {
      const tally = byName.get(name) ?? { name, count: 0, minutes: 0 };
      tally.count += 1;
      tally.minutes += minutes;
      byName.set(name, tally);
    }
  }
  return [...byName.values()].sort((a, b) => b.count - a.count || b.minutes - a.minutes);
}
