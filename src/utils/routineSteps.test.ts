import { nextStep, stepExtras, useRoutinesStore } from '@/store/routinesStore';
import type { Routine, RoutineStepEvent } from '@/types';

import { buildRoutineRuns, stepRates } from './analytics/routines';
import { todayISO } from './date';
import { routineClock } from './routineClock';
import { routineDayState } from './routineDay';
import { routineLengthMinutes } from './routineStatus';
import {
  isStepOn,
  requiredStepsFor,
  STEP_NOTE_MAX,
  stepLabel,
  stepLink,
  stepsFor,
} from './routineSteps';

const WED = '2026-10-14';
const THU = '2026-10-15';
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).toISOString();

/** A morning: Wake, a gym bag on Mon and Wed only, an optional stretch, Shower. */
function routine(patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r1',
    userId: 'local',
    name: 'Morning flow',
    type: 'morning',
    days: [],
    steps: [
      { id: 'wake', title: 'Wake', durationMinutes: 3 },
      { id: 'bag', title: 'Pack gym bag', durationMinutes: 5, days: [1, 3] },
      { id: 'stretch', title: 'Stretch', durationMinutes: 15, optional: true },
      { id: 'shower', title: 'Shower', durationMinutes: 15, emoji: '🚿' },
    ],
    completedStepIds: [],
    lastCompletedOn: WED,
    active: true,
    createdAt: '2026-09-01T05:00:00.000Z',
    updatedAt: '2026-09-01T05:00:00.000Z',
    ...patch,
  } as Routine;
}

describe('which steps a day has', () => {
  it('hides a step on the days that are not its own', () => {
    const r = routine();
    expect(isStepOn(r.steps[1]!, WED)).toBe(true);
    expect(stepsFor(r, THU).map((s) => s.id)).toEqual(['wake', 'stretch', 'shower']);
  });

  it('asks for the day’s steps less the optional ones — unless all of them are', () => {
    expect(requiredStepsFor(routine(), WED).map((s) => s.id)).toEqual(['wake', 'bag', 'shower']);
    const allOptional = routine({
      steps: [
        { id: 'a', title: 'A', optional: true },
        { id: 'b', title: 'B', optional: true },
      ],
    });
    expect(requiredStepsFor(allOptional, WED)).toHaveLength(2);
  });

  it('plans the length of the day’s steps', () => {
    // 3 + 5 + 15 on a Wednesday; no gym bag on a Thursday; the stretch never.
    expect(routineLengthMinutes(routine(), WED)).toBe(23);
    expect(routineLengthMinutes(routine(), THU)).toBe(18);
  });
});

describe('a day with an optional step and a step of its own days', () => {
  it('is done without the optional step, and a Thursday never asks for the gym bag', () => {
    const wed = routineDayState(routine({ completedStepIds: ['wake', 'bag', 'shower'] }), [], WED);
    expect(wed).toMatchObject({ status: 'done', handled: 3, total: 3 });
    const thu = routineDayState(
      routine({ lastCompletedOn: THU, completedStepIds: ['wake', 'shower'] }),
      [],
      THU,
    );
    expect(thu).toMatchObject({ status: 'done', handled: 2, total: 2 });
  });

  it('counts an optional step done, without it being needed', () => {
    const day = routineDayState(routine({ completedStepIds: ['wake', 'stretch'] }), [], WED);
    expect(day).toMatchObject({ status: 'inProgress', completed: 2, handled: 1, total: 3 });
  });

  it('never asks for the optional step next, and gives it no turn on the clock', () => {
    const r = routine({
      completedStepIds: ['wake', 'bag'],
      startLog: [{ date: WED, at: at(WED, '07:00') }],
      stepLog: [
        { date: WED, stepId: 'wake', status: 'completed', at: at(WED, '07:03') },
        { date: WED, stepId: 'bag', status: 'completed', at: at(WED, '07:08') },
      ],
    });
    expect(routineClock(r, new Date(`${WED}T07:10:00`).getTime(), WED)!.step.id).toBe('shower');
  });
});

describe('the store', () => {
  it('finishes the day once the steps asked for are done, optional or not', async () => {
    const today = todayISO();
    const r = routine({
      lastCompletedOn: today,
      steps: [
        { id: 'wake', title: 'Wake' },
        { id: 'stretch', title: 'Stretch', optional: true },
      ],
    });
    useRoutinesStore.setState({ routines: [r], loaded: true });
    expect(nextStep(r)!.id).toBe('wake');
    await useRoutinesStore.getState().toggleStep('r1', 'wake');
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedDates).toContain(today);
    expect(nextStep(after)).toBeNull();
  });

  it('keeps only the details a step has, tidied', () => {
    expect(
      stepExtras({
        note: `  ${'x'.repeat(400)} `,
        url: ' https://example.com/x ',
        optional: false,
        days: [5, 1],
        emoji: ' ',
      }),
    ).toEqual({ note: 'x'.repeat(STEP_NOTE_MAX), url: 'https://example.com/x', days: [1, 5] });
    expect(stepExtras({})).toEqual({});
  });
});

describe('a step’s link and label', () => {
  it('opens http and https only', () => {
    expect(stepLink({ id: 's', title: 'S', url: 'https://example.com/a' })).toBe(
      'https://example.com/a',
    );
    expect(stepLink({ id: 's', title: 'S', url: 'javascript:alert(1)' })).toBeNull();
    expect(stepLink({ id: 's', title: 'S', url: 'not a link' })).toBeNull();
    expect(stepLink({ id: 's', title: 'S' })).toBeNull();
  });

  it('puts the emoji before the title', () => {
    expect(stepLabel({ title: 'Shower', emoji: '🚿' })).toBe('🚿 Shower');
    expect(stepLabel({ title: 'Wake' })).toBe('Wake');
  });
});

describe('Analytics', () => {
  // Finished every day Mon 12 – Wed 14 Oct, the gym bag done on its own days.
  const days = ['2026-10-12', '2026-10-13', '2026-10-14'];
  const done = (date: string, stepId: string, hhmm: string): RoutineStepEvent => ({
    date,
    stepId,
    status: 'completed',
    at: at(date, hhmm),
  });
  const r = routine({
    createdAt: '2026-10-12T05:00:00.000Z',
    startLog: days.map((d) => ({ date: d, at: at(d, '07:00') })),
    completedDates: days,
    stepLog: [
      ...days.flatMap((d) => [done(d, 'wake', '07:03'), done(d, 'shower', '07:20')]),
      done('2026-10-12', 'bag', '07:08'),
      done('2026-10-14', 'bag', '07:08'),
    ],
  });

  it('rates a step on its own days only', () => {
    const run = buildRoutineRuns([r], 28, WED)[0]!;
    const bag = stepRates(run).find((f) => f.id.endsWith('-bag'))!;
    // Monday and Wednesday, both done — not "2 of 3", with Tuesday a miss.
    expect(bag.n).toBe(2);
  });

  it('says a run stopped at the first step the day asked for and didn’t get', () => {
    const stopped = routine({
      createdAt: '2026-10-15T05:00:00.000Z',
      lastCompletedOn: THU,
      startLog: [{ date: THU, at: at(THU, '07:00') }],
      stepLog: [done(THU, 'wake', '07:03')],
    });
    // Thursday: no gym bag, the stretch is optional — it stopped at Shower.
    const day = buildRoutineRuns([stopped], 28, THU)[0]!.days.find((d) => d.date === THU)!;
    expect(day.stoppedAtStep).toBe(4);
  });
});
