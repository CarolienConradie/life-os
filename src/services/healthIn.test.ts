import { createHash } from 'crypto';

import { handleHealthIn } from '../../supabase/functions/_shared/healthInHandler';
import { readHealthExport } from '../../supabase/functions/_shared/healthReadings';

/**
 * The way in for Apple Health data: what the phone's export app sends, and the
 * days it becomes. The shapes are the ones its help pages document.
 */

const metric = (name: string, units: string, data: unknown[]) => ({ name, units, data });
const read = (metrics: unknown[], workouts: unknown[] = []) =>
  readHealthExport({ data: { metrics, workouts } })!;
const only = (metrics: unknown[], workouts: unknown[] = []) => {
  const { days } = read(metrics, workouts);
  expect(days).toHaveLength(1);
  return days[0]!;
};

describe('reading an export', () => {
  it('takes a summarised day as it is', () => {
    const day = only([
      metric('step_count', 'count', [
        { qty: 8500, date: '2026-12-31 00:00:00 +0200', source: 'Apple Watch|iPhone' },
      ]),
    ]);
    expect(day).toEqual({
      date: '2026-12-31',
      sums: { steps: 8500 },
      latest: {},
      sleep: {},
      workouts: [],
    });
  });

  it('counts a walk once when the phone and the watch both did', () => {
    const at = (hour: number, qty: number, source: string) => ({
      qty,
      source,
      date: `2026-12-31 ${String(hour).padStart(2, '0')}:10:00 +0200`,
    });
    const day = only([
      metric('step_count', 'count', [
        at(8, 600, 'iPhone'),
        at(8, 400, 'Apple Watch'),
        at(8, 350, 'Apple Watch'),
        // The watch was charging.
        at(13, 900, 'iPhone'),
      ]),
    ]);
    expect(day.sums.steps).toBe(750 + 900);
  });

  it('keeps the day the person was in, whatever the offset', () => {
    const { days } = read([
      metric('step_count', 'count', [
        { qty: 10, date: '2026-12-31 23:50:00 +0200' },
        { qty: 20, date: '2027-01-01 00:10:00 +0200' },
      ]),
    ]);
    expect(days.map((d) => [d.date, d.sums.steps])).toEqual([
      ['2026-12-31', 10],
      ['2027-01-01', 20],
    ]);
  });

  it('reads a 12-hour clock', () => {
    const { days } = read([
      metric('sleep_analysis', 'hr', [
        {
          date: '2026-12-31 12:00:00 AM +0200',
          totalSleep: 7,
          sleepStart: '2026-12-30 11:15:00 PM +0200',
          sleepEnd: '2026-12-31 6:45:00 AM +0200',
        },
      ]),
    ]);
    expect(days[0]!.sleep).toEqual({ asleep: 420, bedtime: -45, wakeTime: 405 });
  });

  it.each([
    ['walking_running_distance', 'mi', 2, 'sums', 'distance', 3.22],
    ['walking_running_distance', 'm', 3200, 'sums', 'distance', 3.2],
    ['active_energy', 'kJ', 1000, 'sums', 'activeEnergy', 239.01],
    ['apple_exercise_time', 'min', 31, 'sums', 'exercise', 31],
    ['time_in_daylight', 'hr', 1.5, 'sums', 'daylight', 90],
    ['weight_body_mass', 'lb', 150, 'latest', 'weight', 68.04],
    ['apple_sleeping_wrist_temperature', 'degF', 96.8, 'latest', 'wristTemperature', 36],
    ['blood_oxygen_saturation', '%', 0.97, 'latest', 'bloodOxygen', 97],
    ['blood_oxygen_saturation', '%', 97, 'latest', 'bloodOxygen', 97],
  ] as const)('reads %s in %s', (name, units, qty, group, key, expected) => {
    const day = only([metric(name, units, [{ qty, date: '2026-12-31 08:00:00 +0200' }])]);
    expect(day[group]).toEqual({ [key]: expected });
  });

  it('averages a heart rate and takes the last weight', () => {
    const day = only([
      metric('heart_rate', 'count/min', [
        { Min: 50, Avg: 60, Max: 80, date: '2026-12-31 08:00:00 +0200' },
        { Min: 60, Avg: 70, Max: 90, date: '2026-12-31 09:00:00 +0200' },
      ]),
      metric('weight_body_mass', 'kg', [
        { qty: 70, date: '2026-12-31 07:00:00 +0200' },
        { qty: 69.6, date: '2026-12-31 19:00:00 +0200' },
      ]),
    ]);
    expect(day.latest).toEqual({ heartRate: 65, weight: 69.6 });
  });

  it('reads a night the app summed up', () => {
    const day = only([
      metric('sleep_analysis', 'hr', [
        {
          date: '2026-12-31 00:00:00 +0200',
          totalSleep: 7.2,
          asleep: 0,
          core: 4.2,
          deep: 1,
          rem: 2,
          awake: 0.25,
          sleepStart: '2026-12-30 22:50:00 +0200',
          sleepEnd: '2026-12-31 06:20:00 +0200',
          inBed: 0,
          source: 'Apple Watch',
        },
      ]),
    ]);
    expect(day.date).toBe('2026-12-31');
    expect(day.sleep).toEqual({
      asleep: 432,
      core: 252,
      deep: 60,
      rem: 120,
      awake: 15,
      bedtime: -70,
      wakeTime: 380,
    });
  });

  it('adds up a night sent as stages, and files an evening start under the next day', () => {
    const stage = (value: string, start: string, end: string, source = 'Apple Watch') => ({
      value,
      start: `${start}:00 +0200`,
      end: `${end}:00 +0200`,
      date: `${start}:00 +0200`,
      qty: 1,
      source,
    });
    const day = only([
      metric('sleep_analysis', 'hr', [
        stage('In Bed', '2026-12-30 21:30', '2026-12-31 06:30'),
        stage('Core', '2026-12-30 22:00', '2026-12-30 23:00'),
        stage('Deep', '2026-12-30 23:00', '2026-12-31 00:30'),
        stage('Awake', '2026-12-31 00:30', '2026-12-31 00:40'),
        stage('REM', '2026-12-31 00:40', '2026-12-31 02:00'),
        // An afternoon nap is not the night.
        stage('Core', '2026-12-31 14:00', '2026-12-31 15:00'),
        // Another app's shorter record of the same night is not added to it.
        stage('Asleep', '2026-12-31 00:00', '2026-12-31 02:00', 'Other app'),
      ]),
    ]);
    expect(day.date).toBe('2026-12-31');
    expect(day.sleep).toEqual({
      asleep: 230,
      core: 60,
      deep: 90,
      rem: 80,
      awake: 10,
      bedtime: -120,
      wakeTime: 120,
    });
  });

  it('reads workouts of either version', () => {
    const day = only(
      [],
      [
        {
          id: 'A1',
          name: 'Running',
          start: '2026-12-31 07:05:00 +0200',
          end: '2026-12-31 07:35:00 +0200',
          duration: 1800,
          activeEnergyBurned: { qty: 300, units: 'kcal' },
          distance: { qty: 5.1, units: 'km' },
        },
        { name: 'Yoga', start: '2026-12-31 18:00:00 +0200', end: '2026-12-31 18:45:00 +0200' },
      ],
    );
    expect(day.workouts).toEqual([
      { id: 'A1', name: 'Running', start: '07:05', minutes: 30, kcal: 300, km: 5.1 },
      { id: '2026-12-31 18:00 Yoga', name: 'Yoga', start: '18:00', minutes: 45 },
    ]);
  });

  it('names what it has no use for, and ignores what it cannot read', () => {
    const { days, skipped } = read([
      metric('dietary_water', 'mL', [{ qty: 250, date: '2026-12-31 08:00:00 +0200' }]),
      metric('step_count', 'count', [{ qty: 'many', date: '2026-12-31' }, { qty: 5 }, null]),
    ]);
    expect(skipped).toEqual(['dietary_water']);
    expect(readHealthExport({ data: { workouts: [] } })!.skipped).toBeNull();
    expect(days).toEqual([]);
  });

  it('is null for something that is not an export', () => {
    expect(readHealthExport(null)).toBeNull();
    expect(readHealthExport({ hello: 1 })).toBeNull();
    expect(readHealthExport([])).toBeNull();
  });
});

describe('the health-in function', () => {
  const KEY = `lifeos_${'ab12'.repeat(16)}`;
  const HASH = createHash('sha256').update(KEY).digest('hex');
  const BODY = JSON.stringify({
    data: {
      metrics: [metric('step_count', 'count', [{ qty: 9, date: '2026-12-31 00:00:00 +0200' }])],
    },
  });

  function send({ key = KEY, body = BODY, method = 'POST', saves = true } = {}) {
    const calls: { url: string; body?: string }[] = [];
    const fetchFn = (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, body: init.body as string | undefined });
      const reply = (status: number, value: unknown) =>
        ({ ok: status < 300, status, json: async () => value }) as Response;
      if (url.includes('/health_keys'))
        return reply(200, url.endsWith(`key_hash=eq.${HASH}`) ? [{ user_id: 'u1' }] : []);
      return reply(saves ? 204 : 500, null);
    }) as unknown as typeof fetch;
    const response = handleHealthIn(
      new Request('https://fn.test/health-in', {
        method,
        headers: { 'x-health-key': key },
        ...(method === 'POST' && { body }),
      }),
      { supabaseUrl: 'https://db.test', serviceRoleKey: 'service', fetch: fetchFn },
    );
    return { response, calls };
  }

  it('saves the days to the account the key belongs to', async () => {
    const { response, calls } = send();
    const answer = await response;
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ days: 1, skipped: [] });
    expect(calls[1]!.url).toBe('https://db.test/rest/v1/rpc/record_health_days');
    expect(JSON.parse(calls[1]!.body!)).toMatchObject({
      p_user: 'u1',
      p_days: [{ date: '2026-12-31', sums: { steps: 9 } }],
    });
  });

  it('accepts a key a phone keyboard capitalised', async () => {
    expect((await send({ key: ` L${KEY.slice(1)} ` }).response).status).toBe(200);
  });

  it('refuses an unknown key, and looks up nothing for a malformed one', async () => {
    const unknown = send({ key: `lifeos_${'0'.repeat(64)}` });
    expect((await unknown.response).status).toBe(401);
    expect(unknown.calls).toHaveLength(1);

    const malformed = send({ key: 'x&select=*' });
    expect((await malformed.response).status).toBe(401);
    expect(malformed.calls).toHaveLength(0);
  });

  it('says what is wrong with a body it cannot use, and saves nothing', async () => {
    for (const body of ['date,steps', '{"hello":1}']) {
      const { response, calls } = send({ body });
      expect((await response).status).toBe(400);
      expect(calls).toHaveLength(1);
    }
  });

  it('fails loudly when the save fails, so the phone sends it again', async () => {
    expect((await send({ saves: false }).response).status).toBe(502);
  });

  it('takes only POST', async () => {
    expect((await send({ method: 'GET' }).response).status).toBe(405);
  });
});
