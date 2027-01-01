import type { HealthDay, HealthMetrics } from '@/types';

import { addDays } from '../date';
import { buildHealthSeries, formatHealth, tallyWorkouts } from './health';

const TODAY = '2026-12-31';

/** `readings[0]` is today's, [1] yesterday's, and so on. */
function days(readings: (HealthMetrics | null)[]): Record<string, HealthDay> {
  return Object.fromEntries(
    readings.flatMap((metrics, i) => {
      const date = addDays(TODAY, -i);
      return metrics ? [[date, { date, metrics, workouts: [] }]] : [];
    }),
  );
}

describe('buildHealthSeries', () => {
  it('leaves a gap where there was no reading, and averages only what there was', () => {
    const series = buildHealthSeries(
      days([
        { asleep: 420 },
        null,
        { asleep: 480 },
        { asleep: 400 },
        { asleep: 440 },
        { asleep: 460 },
      ]),
      'asleep',
      7,
      TODAY,
    );
    expect(series.values).toEqual([null, 460, 440, 400, 480, null, 420]);
    expect(series.n).toBe(5);
    expect(series.average?.value).toBe(440);
    expect([series.lowest, series.highest]).toEqual([400, 480]);
  });

  it('waits for five days before an average, and eight for a clock time', () => {
    const four = days([1, 2, 3, 4].map(() => ({ asleep: 420, bedtime: -30 })));
    expect(buildHealthSeries(four, 'asleep', 14, TODAY)).toMatchObject({
      average: null,
      needed: 5,
    });
    expect(buildHealthSeries(four, 'bedtime', 14, TODAY)).toMatchObject({
      average: null,
      needed: 8,
    });
  });

  it('leaves today out of what is still adding up, and keeps last night in', () => {
    const held = days([
      { steps: 900, asleep: 400 },
      { steps: 8000, asleep: 420 },
    ]);
    expect(buildHealthSeries(held, 'steps', 2, TODAY).values).toEqual([null, 8000]);
    expect(buildHealthSeries(held, 'asleep', 2, TODAY).values).toEqual([420, 400]);
  });

  it('averages bedtimes either side of midnight to one near midnight', () => {
    const held = days([-40, 40, -40, 40, -40, 40, -40, 40].map((bedtime) => ({ bedtime })));
    const { average } = buildHealthSeries(held, 'bedtime', 14, TODAY);
    expect(formatHealth('bedtime', average!.value)).toBe('00:00');
  });
});

describe('formatHealth', () => {
  it.each([
    ['asleep', 432, '7h 12m'],
    ['asleep', 119.7, '2h'],
    ['mindful', 0, '0m'],
    ['bedtime', -50, '23:10'],
    ['wakeTime', 405, '06:45'],
    ['restingHeartRate', 57.6, '58 bpm'],
    ['distance', 5.04, `${(5).toFixed(1)} km`],
    ['bloodOxygen', 97.26, '97.3%'],
  ] as const)('%s %s', (metric, value, expected) => {
    expect(formatHealth(metric, value)).toBe(expected);
  });
});

it('tallies workouts inside the window, most often first', () => {
  const workout = (id: string, name: string, minutes: number) => ({
    id,
    name,
    start: '07:00',
    minutes,
  });
  const on = (date: string, ...workouts: HealthDay['workouts']) => ({
    date,
    metrics: {},
    workouts,
  });
  const held = {
    [TODAY]: on(TODAY, workout('a', 'Running', 30), workout('b', 'Yoga', 50)),
    '2026-12-30': on('2026-12-30', workout('c', 'Running', 25)),
    '2026-11-01': on('2026-11-01', workout('d', 'Yoga', 60)),
  };
  expect(tallyWorkouts(held, 14, TODAY)).toEqual([
    { name: 'Running', count: 2, minutes: 55 },
    { name: 'Yoga', count: 1, minutes: 50 },
  ]);
});
