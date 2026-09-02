import { appliesToday } from '@/features/today/agenda';
import type { Routine, RoutineStep } from '@/types';
import { routinePlannedTime, startOn, swapOn, todayISO } from '@/utils';

import {
  hasEssentialSubset,
  nextStep,
  routineProgress,
  routineTotalMinutes,
  selectActiveRoutines,
  selectRoutineById,
  startedTimeToday,
  useRoutinesStore,
} from './routinesStore';

function step(id: string, title = id, patch: Partial<RoutineStep> = {}): RoutineStep {
  return { id, title, ...patch };
}

function mk(patch: Partial<Routine> = {}): Routine {
  const now = new Date().toISOString();
  return {
    id: `routine_${Math.random().toString(36).slice(2)}`,
    userId: 'local',
    name: 'Morning',
    type: 'morning',
    days: [],
    steps: [step('s1'), step('s2'), step('s3')],
    completedStepIds: [],
    active: true,
    createdAt: now,
    updatedAt: now,
    ...patch,
  } as Routine;
}

beforeEach(() => {
  useRoutinesStore.setState({ routines: [], loaded: true });
});

describe('routine mutations', () => {
  it('add creates a routine with steps and empty completion', async () => {
    await useRoutinesStore.getState().add({
      name: 'Wind down',
      type: 'evening',
      steps: [{ title: 'Stretch' }, { title: '  ' }, { title: 'Journal' }],
    });
    const r = useRoutinesStore.getState().routines[0]!;
    expect(r.name).toBe('Wind down');
    // Blank-only steps are stripped by toSteps.
    expect(r.steps.map((s) => s.title)).toEqual(['Stretch', 'Journal']);
    expect(r.completedStepIds).toEqual([]);
    expect(r.active).toBe(true);
  });

  it('update patches only supplied fields and bumps updatedAt', async () => {
    const r = mk({ id: 'r1', updatedAt: '2020-01-01' });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().update('r1', { name: 'Renamed' });
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.name).toBe('Renamed');
    expect(after.type).toBe('morning');
    expect(after.updatedAt > '2020-01-01').toBe(true);
  });

  it('saveSteps prunes completedStepIds that no longer exist', async () => {
    const r = mk({
      id: 'r1',
      steps: [step('s1'), step('s2'), step('s3')],
      completedStepIds: ['s1', 's2'],
    });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().saveSteps('r1', [step('s1'), step('s4')]);
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.steps.map((s) => s.id)).toEqual(['s1', 's4']);
    expect(after.completedStepIds).toEqual(['s1']);
  });

  it('reorderSteps applies the order and preserves stragglers', async () => {
    const r = mk({
      id: 'r1',
      steps: [step('s1'), step('s2'), step('s3')],
    });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().reorderSteps('r1', ['s3', 's1']);
    const ids = useRoutinesStore.getState().routines[0]!.steps.map((s) => s.id);
    // s2 wasn't in the order list — appended at the end.
    expect(ids).toEqual(['s3', 's1', 's2']);
  });

  it('toggleStep toggles inclusion and stamps lastCompletedOn', async () => {
    const r = mk({ id: 'r1' });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep('r1', 's2');
    let after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedStepIds).toContain('s2');
    expect(after.lastCompletedOn).toBe(todayISO());

    await useRoutinesStore.getState().toggleStep('r1', 's2');
    after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedStepIds).not.toContain('s2');
  });

  it('skipStep toggles a step in/out of skippedStepIds and clears its completion', async () => {
    const r = mk({ id: 'r1', completedStepIds: ['s2'] });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    // Skipping a completed step removes it from completed and adds to skipped.
    await useRoutinesStore.getState().skipStep('r1', 's2');
    let after = useRoutinesStore.getState().routines[0]!;
    expect(after.skippedStepIds).toContain('s2');
    expect(after.completedStepIds).not.toContain('s2');
    expect(after.lastCompletedOn).toBe(todayISO());

    // Skipping again un-skips.
    await useRoutinesStore.getState().skipStep('r1', 's2');
    after = useRoutinesStore.getState().routines[0]!;
    expect(after.skippedStepIds).not.toContain('s2');
  });

  it('completing a skipped step clears the skip (mutually exclusive)', async () => {
    const r = mk({ id: 'r1', skippedStepIds: ['s1'] });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep('r1', 's1');
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedStepIds).toContain('s1');
    expect(after.skippedStepIds).not.toContain('s1');
  });

  it('setStartTime stamps startedAt and lastCompletedOn', async () => {
    const r = mk({ id: 'r1' });
    useRoutinesStore.setState({ routines: [r], loaded: true });
    const iso = new Date().toISOString();

    await useRoutinesStore.getState().setStartTime('r1', iso);
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.startedAt).toBe(iso);
    expect(after.lastCompletedOn).toBe(todayISO());
    expect(startedTimeToday(after)).toMatch(/^\d{2}:\d{2}$/);
  });

  it('toggleStep auto-stamps startedAt on the first completion of the day', async () => {
    const r = mk({ id: 'r1' });
    useRoutinesStore.setState({ routines: [r], loaded: true });
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    expect(useRoutinesStore.getState().routines[0]!.startedAt).toBeDefined();
  });

  it('toggleEssentialsOnly skips non-essential steps, and restores them when toggled again', async () => {
    const r = mk({
      id: 'r1',
      steps: [step('s1', 'Core', { essential: true }), step('s2', 'Extra'), step('s3', 'Bonus')],
    });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleEssentialsOnly('r1');
    let after = useRoutinesStore.getState().routines[0]!;
    expect(after.skippedStepIds!.sort()).toEqual(['s2', 's3']);
    // The essential step remains the only unhandled one.
    expect(nextStep(after)?.id).toBe('s1');

    await useRoutinesStore.getState().toggleEssentialsOnly('r1');
    after = useRoutinesStore.getState().routines[0]!;
    expect(after.skippedStepIds ?? []).toEqual([]);
  });

  it('toggleEssentialsOnly is a no-op when no step is marked essential', async () => {
    const r = mk({ id: 'r1' }); // no essentials
    useRoutinesStore.setState({ routines: [r], loaded: true });
    await useRoutinesStore.getState().toggleEssentialsOnly('r1');
    expect(useRoutinesStore.getState().routines[0]!.skippedStepIds ?? []).toEqual([]);
  });

  it("resetCompletion clears completedStepIds and skippedOn and unlogs today's skip", async () => {
    const r = mk({
      id: 'r1',
      completedStepIds: ['s1', 's2'],
      skippedOn: todayISO(),
      skippedDates: [todayISO()],
    });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().resetCompletion('r1');
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedStepIds).toEqual([]);
    expect(after.skippedOn).toBeUndefined();
    expect(after.skippedDates).toEqual([]);
  });

  it('skipToday marks every step done, stamps skippedOn and logs the date', async () => {
    const r = mk({ id: 'r1' });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().skipToday('r1');
    let after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedStepIds.sort()).toEqual(['s1', 's2', 's3']);
    expect(after.skippedOn).toBe(todayISO());
    expect(after.skippedDates).toEqual([todayISO()]);

    // Skipping again must not duplicate the history entry.
    await useRoutinesStore.getState().skipToday('r1');
    after = useRoutinesStore.getState().routines[0]!;
    expect(after.skippedDates).toEqual([todayISO()]);
  });

  it('remove deletes; restore reinserts', async () => {
    const r = mk({ id: 'r1' });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().remove('r1');
    expect(useRoutinesStore.getState().routines).toHaveLength(0);

    await useRoutinesStore.getState().restore(r);
    expect(useRoutinesStore.getState().routines.find((x) => x.id === 'r1')).toBeDefined();
  });

  it('completing the final step stamps today into completedDates', async () => {
    const r = mk({ id: 'r1', completedStepIds: ['s1', 's2'] });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep('r1', 's3');
    expect(useRoutinesStore.getState().routines[0]!.completedDates).toEqual([todayISO()]);
  });

  it('un-completing a step removes today from completedDates', async () => {
    const r = mk({ id: 'r1', completedStepIds: ['s1', 's2', 's3'], completedDates: [todayISO()] });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep('r1', 's3');
    expect(useRoutinesStore.getState().routines[0]!.completedDates ?? []).toEqual([]);
  });

  it('a routine fully handled via completed + skipped steps logs a completion', async () => {
    const r = mk({ id: 'r1', completedStepIds: ['s1'], skippedStepIds: ['s2'] });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().skipStep('r1', 's3');
    expect(useRoutinesStore.getState().routines[0]!.completedDates).toEqual([todayISO()]);
  });

  it('skipToday logs a skip, never a completion, for that day', async () => {
    const r = mk({ id: 'r1', completedDates: [todayISO()] });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().skipToday('r1');
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.skippedOn).toBe(todayISO());
    expect(after.completedDates ?? []).toEqual([]);
  });

  it('resetCompletion unlogs today from completedDates', async () => {
    const r = mk({
      id: 'r1',
      completedStepIds: ['s1', 's2', 's3'],
      completedDates: [todayISO()],
      lastCompletedOn: todayISO(),
    });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().resetCompletion('r1');
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedStepIds).toEqual([]);
    expect(after.completedDates ?? []).toEqual([]);
  });
});

describe('routine pure helpers', () => {
  it('routineProgress is handled/total (completed OR skipped), 0 when no steps', () => {
    expect(routineProgress(mk({ completedStepIds: ['s1'] }))).toBeCloseTo(1 / 3);
    expect(routineProgress(mk({ completedStepIds: ['s1', 's2', 's3'] }))).toBe(1);
    expect(routineProgress(mk({ steps: [], completedStepIds: [] }))).toBe(0);
    // Skipped steps count toward progress so the routine can still reach 100%.
    expect(routineProgress(mk({ completedStepIds: ['s1'], skippedStepIds: ['s2'] }))).toBeCloseTo(
      2 / 3,
    );
    expect(routineProgress(mk({ completedStepIds: ['s1', 's2'], skippedStepIds: ['s3'] }))).toBe(1);
  });

  it('nextStep returns the first not-yet-handled step, skipping over skipped ones', () => {
    expect(nextStep(mk({ completedStepIds: [] }))?.id).toBe('s1');
    expect(nextStep(mk({ completedStepIds: ['s1'] }))?.id).toBe('s2');
    expect(nextStep(mk({ completedStepIds: ['s1', 's2', 's3'] }))).toBeNull();
    // s1 completed, s2 skipped → next unhandled is s3.
    expect(nextStep(mk({ completedStepIds: ['s1'], skippedStepIds: ['s2'] }))?.id).toBe('s3');
    // all handled via a mix → complete.
    expect(nextStep(mk({ completedStepIds: ['s1', 's3'], skippedStepIds: ['s2'] }))).toBeNull();
  });

  it('routineTotalMinutes prefers the routine duration, else sums step durations', () => {
    expect(
      routineTotalMinutes(
        mk({
          steps: [
            step('s1', 'a', { durationMinutes: 5 }),
            step('s2', 'b', { durationMinutes: 10 }),
          ],
        }),
      ),
    ).toBe(15);
    // Explicit whole-routine duration overrides the step sum.
    expect(
      routineTotalMinutes(
        mk({ durationMinutes: 30, steps: [step('s1', 'a', { durationMinutes: 5 })] }),
      ),
    ).toBe(30);
    expect(routineTotalMinutes(mk({ steps: [step('s1')] }))).toBe(0);
  });

  it('hasEssentialSubset is true only with a proper non-empty subset', () => {
    expect(
      hasEssentialSubset(mk({ steps: [step('s1', 'a', { essential: true }), step('s2')] })),
    ).toBe(true);
    expect(hasEssentialSubset(mk({ steps: [step('s1'), step('s2')] }))).toBe(false); // none
    expect(
      hasEssentialSubset(
        mk({ steps: [step('s1', 'a', { essential: true }), step('s2', 'b', { essential: true })] }),
      ),
    ).toBe(false); // all essential
  });

  it('appliesToday: empty days = every day', () => {
    expect(appliesToday(mk({ days: [] }), new Date('2026-07-08T12:00:00'))).toBe(true);
  });

  it('appliesToday: matches the day-of-week list', () => {
    // 2026-07-08 is a Wednesday (getDay() === 3).
    const wed = new Date('2026-07-08T12:00:00');
    expect(appliesToday(mk({ days: [1, 3, 5] }), wed)).toBe(true);
    expect(appliesToday(mk({ days: [0, 6] }), wed)).toBe(false);
  });
});

describe('routine selectors', () => {
  beforeEach(() => {
    useRoutinesStore.setState({
      routines: [mk({ id: 'active', active: true }), mk({ id: 'paused', active: false })],
      loaded: true,
    });
  });

  it('selectActiveRoutines excludes inactive', () => {
    const ids = selectActiveRoutines(useRoutinesStore.getState()).map((r) => r.id);
    expect(ids).toEqual(['active']);
  });

  it('selectRoutineById returns match or null', () => {
    expect(selectRoutineById('active')(useRoutinesStore.getState())?.id).toBe('active');
    expect(selectRoutineById('missing')(useRoutinesStore.getState())).toBeNull();
  });
});

describe('step log — the history the daily reset used to destroy', () => {
  const today = todayISO();
  const logOf = (id: string) =>
    useRoutinesStore.getState().routines.find((r) => r.id === id)!.stepLog ?? [];

  it('records a completed step for today', async () => {
    const r = mk();
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep(r.id, 's1');

    expect(logOf(r.id)).toEqual([
      expect.objectContaining({ date: today, stepId: 's1', status: 'completed' }),
    ]);
  });

  it('records a skipped step distinctly from a completed one', async () => {
    const r = mk();
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep(r.id, 's1');
    await useRoutinesStore.getState().skipStep(r.id, 's2');

    expect(logOf(r.id).map((e) => [e.stepId, e.status])).toEqual([
      ['s1', 'completed'],
      ['s2', 'skipped'],
    ]);
  });

  it('un-ticking clears the entry instead of recording a skip', async () => {
    const r = mk();
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep(r.id, 's1');
    await useRoutinesStore.getState().toggleStep(r.id, 's1');

    expect(logOf(r.id)).toEqual([]);
  });

  it('changing a decision replaces the entry rather than adding a second', async () => {
    const r = mk();
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep(r.id, 's1');
    await useRoutinesStore.getState().skipStep(r.id, 's1');

    expect(logOf(r.id)).toHaveLength(1);
    expect(logOf(r.id)[0]!.status).toBe('skipped');
  });

  it("keeps yesterday's entries when the day resets", async () => {
    // The whole reason this column exists: completedStepIds is wiped at
    // midnight, so before it there was no way to know where a routine stopped
    // on any day but today.
    const yesterday = '2026-08-01';
    const r = mk({
      lastCompletedOn: yesterday,
      completedStepIds: ['s1', 's2'],
      stepLog: [
        { date: yesterday, stepId: 's1', status: 'completed', at: `${yesterday}T06:10:00.000Z` },
        { date: yesterday, stepId: 's2', status: 'skipped', at: `${yesterday}T06:12:00.000Z` },
      ],
    });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep(r.id, 's3');

    const log = logOf(r.id);
    expect(log.filter((e) => e.date === yesterday)).toHaveLength(2);
    expect(log.filter((e) => e.date === today)).toHaveLength(1);
  });

  it('a whole-routine skip records no step decisions', async () => {
    // Skipping the routine is one decision about the routine. Writing it down
    // as "every step skipped" would make a day it never started look like a
    // day it stopped at the end.
    const r = mk();
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep(r.id, 's1');
    await useRoutinesStore.getState().skipToday(r.id);

    expect(logOf(r.id)).toEqual([]);
    expect(useRoutinesStore.getState().routines.find((x) => x.id === r.id)!.skippedDates).toContain(
      today,
    );
  });
});

describe('swapToday', () => {
  it('stands the original down as replaced, not skipped, and starts the substitute', async () => {
    const today = todayISO();
    const original = mk({ id: 'r1', name: 'Long morning' });
    const substitute = mk({ id: 'r2', name: 'Ten-minute reset', days: [6] });
    useRoutinesStore.setState({ routines: [original, substitute], loaded: true });

    await useRoutinesStore.getState().swapToday('r1', 'r2');
    const [after, stand] = useRoutinesStore.getState().routines;

    // Replaced — the slot was used, so it is not filed as a skip.
    expect(swapOn(after!, today)?.withRoutineId).toBe('r2');
    expect(after!.skippedOn).toBeUndefined();
    expect(after!.skippedDates ?? []).not.toContain(today);
    // …and never as a completion, despite every step being marked handled so it
    // stops asking.
    expect(after!.completedDates ?? []).not.toContain(today);
    expect(routineProgress(after!)).toBe(1);

    // The substitute took over the slot, with the time it actually began.
    expect(startedTimeToday(stand!)).toBeTruthy();
    const start = startOn(stand!.startLog, today);
    expect(start?.insteadOfRoutineId).toBe('r1');
    // Measured against the slot it inherited, not its own type default.
    expect(start?.plannedTime).toBe(routinePlannedTime(original));
  });

  it('refuses to swap a routine with itself', async () => {
    const only = mk({ id: 'r1' });
    useRoutinesStore.setState({ routines: [only], loaded: true });
    await useRoutinesStore.getState().swapToday('r1', 'r1');
    expect(useRoutinesStore.getState().routines[0]!.swapLog).toBeUndefined();
  });

  it('resetCompletion withdraws the day entirely — start and substitution too', async () => {
    const today = todayISO();
    useRoutinesStore.setState({
      routines: [mk({ id: 'r1' }), mk({ id: 'r2' })],
      loaded: true,
    });
    await useRoutinesStore.getState().swapToday('r1', 'r2');
    await useRoutinesStore.getState().resetCompletion('r1');
    await useRoutinesStore.getState().resetCompletion('r2');
    const [a, b] = useRoutinesStore.getState().routines;
    expect(swapOn(a!, today)).toBeUndefined();
    expect(startOn(b!.startLog, today)).toBeUndefined();
    expect(b!.startedAt).toBeUndefined();
  });
});
