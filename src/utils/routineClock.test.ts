import type { Routine, RoutineStart } from '@/types';

import { formatClockMs, routineClock } from './routineClock';

const DAY = '2026-10-14';
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00`).toISOString();
const t = (hhmm: string) => new Date(`${DAY}T${hhmm}:00`).getTime();
const MIN = 60_000;

function routine(start: Partial<RoutineStart> | null, patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    steps: [
      { id: 'wake', title: 'Wake', durationMinutes: 3, essential: true },
      { id: 'stretch', title: 'Stretch', durationMinutes: 15 },
      { id: 'shower', title: 'Shower', durationMinutes: 15, essential: true },
    ],
    completedStepIds: [],
    lastCompletedOn: DAY,
    startLog: start ? [{ date: DAY, at: at('07:00'), ...start }] : [],
    active: true,
    createdAt: '2026-01-01T06:00:00.000Z',
    updatedAt: '2026-01-01T06:00:00.000Z',
    ...patch,
  } as Routine;
}

describe('routineClock', () => {
  it('is nothing until the run starts', () => {
    expect(routineClock(routine(null), t('07:01'), DAY)).toBeNull();
  });

  it('counts the first step down from the start', () => {
    const clock = routineClock(routine({}), t('07:02'), DAY)!;
    expect(clock.step.id).toBe('wake');
    expect(clock.remainingMs).toBe(1 * MIN);
    // 07:02 + 1 min left of Wake + 15 + 15.
    expect(clock.endsAt).toBe(t('07:33'));
    expect(clock.essentialsEndsAt).toBe(t('07:18'));
  });

  it('starts the next step at the previous step’s decision, and runs over gently', () => {
    const r = routine(
      {},
      {
        completedStepIds: ['wake'],
        stepLog: [{ date: DAY, stepId: 'wake', status: 'completed', at: at('07:04') }],
      },
    );
    const clock = routineClock(r, t('07:21'), DAY)!;
    expect(clock.step.id).toBe('stretch');
    expect(clock.elapsedMs).toBe(17 * MIN);
    expect(clock.remainingMs).toBe(-2 * MIN);
    // Over: the step contributes nothing more; Shower's 15 is still to come.
    expect(clock.endsAt).toBe(t('07:36'));
  });

  it('leaves a pause out, and freezes while paused', () => {
    const paused = routine({ pauses: [{ from: at('07:01') }] });
    const at0710 = routineClock(paused, t('07:10'), DAY)!;
    expect(at0710.paused).toBe(true);
    expect(at0710.elapsedMs).toBe(1 * MIN);
    const resumed = routine({ pauses: [{ from: at('07:01'), to: at('07:09') }] });
    expect(routineClock(resumed, t('07:10'), DAY)!.elapsedMs).toBe(2 * MIN);
  });

  it('adds minutes given with +1 / +5 to the step', () => {
    const clock = routineClock(routine({ extendMs: { wake: 5 * MIN } }), t('07:02'), DAY)!;
    expect(clock.plannedMs).toBe(8 * MIN);
    expect(clock.remainingMs).toBe(6 * MIN);
  });

  it('counts a step with no length up, and says the projection is a floor', () => {
    const r = routine({}, { steps: [{ id: 'free', title: 'Journal' }] });
    const clock = routineClock(r, t('07:05'), DAY)!;
    expect(clock.remainingMs).toBeNull();
    expect(clock.elapsedMs).toBe(5 * MIN);
    expect(clock.untimed).toBe(1);
  });

  it('calls a step open for hours left, not running — the same line Analytics draws', () => {
    expect(routineClock(routine({}), t('08:59'), DAY)!.left).toBe(false);
    expect(routineClock(routine({}), t('09:01'), DAY)!.left).toBe(true);
  });

  it('is nothing once every step is decided', () => {
    const r = routine({}, { completedStepIds: ['wake', 'stretch'], skippedStepIds: ['shower'] });
    expect(routineClock(r, t('07:30'), DAY)).toBeNull();
  });
});

describe('formatClockMs', () => {
  it('reads minutes and seconds, and hours when there are any', () => {
    expect(formatClockMs(272_000)).toBe('4:32');
    expect(formatClockMs(-130_000)).toBe('2:10');
    expect(formatClockMs(3_730_000)).toBe('1:02:10');
  });
});
