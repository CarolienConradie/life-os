import { appliesToday } from '@/features/today/agenda';

const mockFeedback = jest.fn();
jest.mock('@/utils/completionFeedback', () => ({
  fireCompletionFeedback: (event: string) => mockFeedback(event),
}));
import type { Habit, Routine, RoutineStep } from '@/types';
import {
  isRunPaused,
  routineDayState,
  routinePlannedTime,
  startOn,
  swapOn,
  todayISO,
} from '@/utils';

import { useHabitsStore } from './habitsStore';
import {
  daySnapshot,
  hasEssentialSubset,
  isEssentialsOnly,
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
    // Today's live state is stamped with its day, as every write stamps it; a
    // record without one is yesterday's as far as the daily reset knows.
    lastCompletedOn: todayISO(),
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

  it('Lite keeps a non-essential step already done, and leaving it keeps it too', async () => {
    // Turning on Essentials after Meditation was done used to re-file it as
    // skipped and overwrite its "completed" entry in the step log.
    const r = mk({
      id: 'r1',
      steps: [step('s1', 'Core', { essential: true }), step('s2', 'Meditate'), step('s3', 'Bonus')],
    });
    useRoutinesStore.setState({ routines: [r], loaded: true });
    await useRoutinesStore.getState().toggleStep('r1', 's2');

    await useRoutinesStore.getState().toggleEssentialsOnly('r1');
    let after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedStepIds).toEqual(['s2']);
    expect(after.skippedStepIds).toEqual(['s3']);
    expect(isEssentialsOnly(after)).toBe(true);
    const meditate = (after.stepLog ?? []).find((e) => e.stepId === 's2');
    expect(meditate?.status).toBe('completed');

    await useRoutinesStore.getState().toggleEssentialsOnly('r1');
    after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedStepIds).toEqual(['s2']);
    expect(after.skippedStepIds ?? []).toEqual([]);
    expect(isEssentialsOnly(after)).toBe(false);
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

  it('skipToday stamps skippedOn and logs the date, leaving the steps as they were', async () => {
    const r = mk({ id: 'r1', completedStepIds: ['s1'] });
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().skipToday('r1');
    let after = useRoutinesStore.getState().routines[0]!;
    // Not every step ticked as bookkeeping: a skip is read from `skippedOn`.
    expect(after.completedStepIds).toEqual(['s1']);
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
    // …and yesterday's ticks stay yesterday's. The first tap of the day used
    // to decide from yesterday's list, so s1 and s2 became today's too.
    const after = useRoutinesStore.getState().routines.find((x) => x.id === r.id)!;
    expect(after.completedStepIds).toEqual(['s3']);
    expect(after.skippedStepIds).toEqual([]);
  });

  it('a skip after starting keeps the steps that were done', async () => {
    // Skipping used to clear the day's step log, so a routine skipped after two
    // steps lost them from the record — and undoing the skip then blanked the
    // whole morning. The skip is one decision about the routine; what was done
    // before it stays done.
    const r = mk();
    useRoutinesStore.setState({ routines: [r], loaded: true });

    await useRoutinesStore.getState().toggleStep(r.id, 's1');
    await useRoutinesStore.getState().skipToday(r.id);

    expect(logOf(r.id).map((e) => [e.stepId, e.status])).toEqual([['s1', 'completed']]);
    expect(useRoutinesStore.getState().routines.find((x) => x.id === r.id)!.skippedDates).toContain(
      today,
    );

    await useRoutinesStore.getState().unskipToday(r.id);
    const back = useRoutinesStore.getState().routines.find((x) => x.id === r.id)!;
    expect(back.completedStepIds).toEqual(['s1']);
    expect(back.skippedOn).toBeUndefined();
    expect(back.skippedDates ?? []).not.toContain(today);
    expect(startOn(back.startLog, today)).toBeDefined();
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
    // …and never as a completion. Its steps are left as they were rather than
    // all ticked as bookkeeping, so nothing can read the swap as a finish.
    expect(after!.completedDates ?? []).not.toContain(today);
    expect(after!.completedStepIds).toEqual([]);
    expect(routineDayState(after!, [after!, stand!]).status).toBe('replaced');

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

describe('a new day, read the same everywhere', () => {
  const today = todayISO();
  const yesterday = '2026-08-01';
  const stale = () =>
    mk({
      id: 'r1',
      lastCompletedOn: yesterday,
      completedStepIds: ['s1', 's2'],
      startedAt: `${yesterday}T06:05:00.000Z`,
    });

  it('selectRoutineById applies the daily reset, and returns the same object between reads', () => {
    useRoutinesStore.setState({ routines: [stale()], loaded: true });
    const read = selectRoutineById('r1');
    const first = read(useRoutinesStore.getState())!;
    expect(first.completedStepIds).toEqual([]);
    expect(first.startedAt).toBeUndefined();
    expect(read(useRoutinesStore.getState())).toBe(first);
  });

  it('a write that opens the day clears yesterday on the record, not only on screen', async () => {
    useRoutinesStore.setState({ routines: [stale()], loaded: true });
    // A start time logged on a new morning names no steps at all — it used to
    // leave yesterday's two ticks on the record under today's date.
    await useRoutinesStore.getState().setStartTime('r1', new Date().toISOString());
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.lastCompletedOn).toBe(today);
    expect(after.completedStepIds).toEqual([]);
    expect(after.skippedStepIds).toEqual([]);
  });

  it('un-ticking yesterday’s step on a new day ticks it for today instead', async () => {
    useRoutinesStore.setState({ routines: [stale()], loaded: true });
    // s1 was ticked yesterday; on screen today it is open, so a tap means "done".
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    expect(useRoutinesStore.getState().routines[0]!.completedStepIds).toEqual(['s1']);
  });
});

describe('rough days, recorded as they happened', () => {
  const today = todayISO();
  const state = (id: string) => {
    const all = useRoutinesStore.getState().routines;
    return routineDayState(
      all.find((r) => r.id === id)!,
      all,
    );
  };

  it('a skipped or swapped-out routine’s steps wait on the decision', async () => {
    useRoutinesStore.setState({
      routines: [mk({ id: 'r1' }), mk({ id: 'r2' }), mk({ id: 'r3' })],
      loaded: true,
    });
    await useRoutinesStore.getState().skipToday('r1');
    await useRoutinesStore.getState().swapToday('r2', 'r3');
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    await useRoutinesStore.getState().skipStep('r2', 's1');
    const [a, b] = useRoutinesStore.getState().routines;
    expect(a!.completedStepIds).toEqual([]);
    expect(b!.skippedStepIds ?? []).toEqual([]);
  });

  it('a finished routine can’t be swapped — Plan B after a finish used to erase it', async () => {
    useRoutinesStore.setState({
      routines: [mk({ id: 'r1', completedStepIds: ['s1', 's2'] }), mk({ id: 'r2' })],
      loaded: true,
    });
    await useRoutinesStore.getState().toggleStep('r1', 's3');
    await useRoutinesStore.getState().swapToday('r1', 'r2');
    const after = useRoutinesStore.getState().routines[0]!;
    expect(swapOn(after, today)).toBeUndefined();
    expect(after.completedDates).toEqual([today]);
  });

  it('a swap keeps what the original had done, and undoing it gives it back', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' }), mk({ id: 'r2' })], loaded: true });
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    await useRoutinesStore.getState().swapToday('r1', 'r2');
    expect(state('r1').status).toBe('replaced');
    expect(state('r2').standingInFor?.id).toBe('r1');

    await useRoutinesStore.getState().unswapToday('r1');
    const [a, b] = useRoutinesStore.getState().routines;
    expect(swapOn(a!, today)).toBeUndefined();
    expect(a!.completedStepIds).toEqual(['s1']);
    expect(state('r1').status).toBe('inProgress');
    // Nothing of the substitute was run: the start the swap stamped goes too.
    expect(startOn(b!.startLog, today)).toBeUndefined();
    expect(b!.startedAt).toBeUndefined();
  });

  it('undoing a skip or swap made before this version doesn’t read as a finish', async () => {
    // The old skip and swap ticked every step as bookkeeping and cleared the
    // step log. Undone after the update, the routine must come back as it was
    // — one step done — not as finished, and not logged as a completion.
    const legacy = (id: string, extra: Partial<Routine>) =>
      mk({
        id,
        completedStepIds: ['s1', 's2', 's3'],
        stepLog: [{ date: today, stepId: 's1', status: 'completed', at: `${today}T07:05:00.000Z` }],
        ...extra,
      });
    useRoutinesStore.setState({
      routines: [
        legacy('r1', { skippedOn: today, skippedDates: [today] }),
        legacy('r2', { swapLog: [{ date: today, withRoutineId: 'r3', at: `${today}T07:10:00Z` }] }),
        mk({ id: 'r3' }),
      ],
      loaded: true,
    });
    await useRoutinesStore.getState().unskipToday('r1');
    await useRoutinesStore.getState().unswapToday('r2');
    for (const id of ['r1', 'r2']) {
      const r = useRoutinesStore.getState().routines.find((x) => x.id === id)!;
      expect(r.completedStepIds).toEqual(['s1']);
      expect(r.completedDates ?? []).not.toContain(today);
      expect(state(id).status).toBe('inProgress');
    }
  });

  it('undoing a swap leaves a substitute that did run with its own start and plan', async () => {
    useRoutinesStore.setState({
      routines: [mk({ id: 'r1' }), mk({ id: 'r2', type: 'evening' })],
      loaded: true,
    });
    await useRoutinesStore.getState().swapToday('r1', 'r2');
    await useRoutinesStore.getState().toggleStep('r2', 's1');
    await useRoutinesStore.getState().unswapToday('r1');
    const sub = useRoutinesStore.getState().routines[1]!;
    const start = startOn(sub.startLog, today);
    expect(start).toBeDefined();
    expect(start?.insteadOfRoutineId).toBeUndefined();
    expect(start?.plannedTime).toBe(routinePlannedTime(sub));
  });

  it('Stop here ends a run without skipping it, and a tick picks it back up', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' })], loaded: true });
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    await useRoutinesStore.getState().stopToday('r1');

    const stopped = useRoutinesStore.getState().routines[0]!;
    expect(state('r1').status).toBe('stopped');
    expect(startOn(stopped.startLog, today)?.stoppedAt).toBeDefined();
    // Not a skip, and the steps left are undecided — not skipped either.
    expect(stopped.skippedDates ?? []).not.toContain(today);
    expect(logOf('r1')).toHaveLength(1);

    await useRoutinesStore.getState().toggleStep('r1', 's2');
    expect(state('r1').status).toBe('inProgress');
    expect(startOn(useRoutinesStore.getState().routines[0]!.startLog, today)?.stoppedAt).toBe(
      undefined,
    );
  });

  it('unstopToday picks a stopped run back up; a run not begun can’t be stopped', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' }), mk({ id: 'r2' })], loaded: true });
    await useRoutinesStore.getState().stopToday('r2');
    expect(state('r2').status).toBe('notStarted');

    await useRoutinesStore.getState().toggleStep('r1', 's1');
    await useRoutinesStore.getState().stopToday('r1');
    await useRoutinesStore.getState().unstopToday('r1');
    expect(state('r1').status).toBe('inProgress');
  });

  it('correcting a stopped run’s start keeps the stop and the plan it was measured against', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' })], loaded: true });
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    await useRoutinesStore.getState().stopToday('r1');
    const before = startOn(useRoutinesStore.getState().routines[0]!.startLog, today)!;
    const at = new Date();
    at.setHours(6, 40, 0, 0);
    await useRoutinesStore.getState().setStartTime('r1', at.toISOString());
    const after = startOn(useRoutinesStore.getState().routines[0]!.startLog, today)!;
    expect(after.at).toBe(at.toISOString());
    expect(after.stoppedAt).toBe(before.stoppedAt);
    expect(after.plannedTime).toBe(before.plannedTime);
  });

  it('Start over can be undone from a snapshot of the day', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' })], loaded: true });
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    await useRoutinesStore.getState().skipStep('r1', 's2');
    const snapshot = daySnapshot(useRoutinesStore.getState().routines[0]!);

    await useRoutinesStore.getState().resetCompletion('r1');
    expect(state('r1').status).toBe('notStarted');

    await useRoutinesStore.getState().restoreDay('r1', snapshot);
    const back = useRoutinesStore.getState().routines[0]!;
    expect(back.completedStepIds).toEqual(['s1']);
    expect(back.skippedStepIds).toEqual(['s2']);
    expect(logOf('r1')).toHaveLength(2);
    expect(startOn(back.startLog, today)).toBeDefined();
  });

  const logOf = (id: string) =>
    (useRoutinesStore.getState().routines.find((r) => r.id === id)!.stepLog ?? []).filter(
      (e) => e.date === today,
    );
});

describe('the finish, and edits that change it', () => {
  const today = todayISO();
  beforeEach(() => mockFeedback.mockClear());

  it('celebrates the decision that settles the last step, skips included', async () => {
    useRoutinesStore.setState({
      routines: [mk({ id: 'r1', completedStepIds: ['s1'], skippedStepIds: ['s2'] })],
      loaded: true,
    });
    await useRoutinesStore.getState().toggleStep('r1', 's3');
    expect(mockFeedback).toHaveBeenLastCalledWith('routineFinished');

    useRoutinesStore.setState({
      routines: [mk({ id: 'r2', completedStepIds: ['s1', 's2'] })],
      loaded: true,
    });
    await useRoutinesStore.getState().skipStep('r2', 's3');
    expect(mockFeedback).toHaveBeenLastCalledWith('routineFinished');
  });

  it('an ordinary step or skip is not the finish', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' })], loaded: true });
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    expect(mockFeedback).toHaveBeenLastCalledWith('routineStepDone');
    await useRoutinesStore.getState().skipStep('r1', 's2');
    expect(mockFeedback).toHaveBeenLastCalledWith('skipped');
  });

  it('deleting the last open step mid-run finishes the day, for History too', async () => {
    useRoutinesStore.setState({
      routines: [mk({ id: 'r1', completedStepIds: ['s1', 's2'], skippedStepIds: ['gone'] })],
      loaded: true,
    });
    await useRoutinesStore.getState().saveSteps('r1', [step('s1'), step('s2')]);
    const after = useRoutinesStore.getState().routines[0]!;
    expect(after.completedDates).toEqual([today]);
    // A skip on a step that no longer exists is pruned with it.
    expect(after.skippedStepIds).toEqual([]);
  });

  it('adding a step to a finished routine takes the day’s completion back', async () => {
    useRoutinesStore.setState({
      routines: [mk({ id: 'r1', completedStepIds: ['s1', 's2', 's3'], completedDates: [today] })],
      loaded: true,
    });
    await useRoutinesStore
      .getState()
      .saveSteps('r1', [step('s1'), step('s2'), step('s3'), step('s4')]);
    expect(useRoutinesStore.getState().routines[0]!.completedDates ?? []).toEqual([]);
  });
});

describe('steps that count toward a habit', () => {
  const today = todayISO();
  const meditate = (patch: Partial<Habit> = {}): Habit =>
    ({
      id: 'h1',
      userId: 'local',
      name: 'Meditate',
      icon: 'leaf-outline',
      color: '#7E9B8A',
      category: 'wellness',
      cadence: 'daily',
      targetPerPeriod: 1,
      completedDates: [],
      archived: false,
      createdAt: '2026-01-01T06:00:00.000Z',
      updatedAt: '2026-01-01T06:00:00.000Z',
      ...patch,
    }) as Habit;
  const linked = () =>
    mk({
      id: 'r1',
      steps: [step('s1'), step('s2', 'Meditation', { habit: { id: 'h1' } }), step('s3')],
    });
  const habitNow = () => useHabitsStore.getState().habits[0]!;

  beforeEach(() => {
    useHabitsStore.setState({ habits: [meditate()], loaded: true });
    useRoutinesStore.setState({ routines: [linked()], loaded: true });
  });

  it('ticking the step logs the habit, and says it came from the routine', async () => {
    await useRoutinesStore.getState().toggleStep('r1', 's2');
    expect(habitNow().completedDates).toEqual([today]);
    expect(habitNow().completionLog?.[0]?.via).toEqual({ routineId: 'r1', stepId: 's2' });
  });

  it('un-ticking takes back exactly that log', async () => {
    await useRoutinesStore.getState().toggleStep('r1', 's2');
    await useRoutinesStore.getState().toggleStep('r1', 's2');
    expect(habitNow().completedDates).toEqual([]);
  });

  it('skipping the step leaves the habit alone', async () => {
    await useRoutinesStore.getState().skipStep('r1', 's2');
    expect(habitNow().completedDates).toEqual([]);
    expect(habitNow().skips ?? []).toEqual([]);
  });

  it('a habit already logged by hand is not logged twice, and keeps its log', async () => {
    useHabitsStore.setState({
      habits: [
        meditate({
          completedDates: [today],
          completionLog: [{ date: today, at: `${today}T06:00:00.000Z` }],
        }),
      ],
      loaded: true,
    });
    await useRoutinesStore.getState().toggleStep('r1', 's2');
    await useRoutinesStore.getState().toggleStep('r1', 's2');
    expect(habitNow().completedDates).toEqual([today]);
    expect(habitNow().completionLog).toEqual([{ date: today, at: `${today}T06:00:00.000Z` }]);
  });

  it('Start over takes the log back, and undoing Start over puts it back', async () => {
    await useRoutinesStore.getState().toggleStep('r1', 's2');
    const snapshot = daySnapshot(useRoutinesStore.getState().routines[0]!);
    await useRoutinesStore.getState().resetCompletion('r1');
    expect(habitNow().completedDates).toEqual([]);
    await useRoutinesStore.getState().restoreDay('r1', snapshot);
    expect(habitNow().completedDates).toEqual([today]);
  });
});

describe('the run clock', () => {
  const today = todayISO();
  const startOf = () => startOn(useRoutinesStore.getState().routines[0]!.startLog, today)!;

  it('a pressed start is a start; one taken from the first tick says it was inferred', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' }), mk({ id: 'r2' })], loaded: true });
    await useRoutinesStore.getState().setStartTime('r1', new Date().toISOString());
    expect(startOf().inferred).toBeUndefined();
    await useRoutinesStore.getState().toggleStep('r2', 's1');
    const r2 = useRoutinesStore.getState().routines[1]!;
    expect(startOn(r2.startLog, today)?.inferred).toBe(true);
  });

  it('pauses and resumes, once each, and a tick carries on from a pause', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' })], loaded: true });
    await useRoutinesStore.getState().setStartTime('r1', new Date().toISOString());
    await useRoutinesStore.getState().pauseRun('r1');
    await useRoutinesStore.getState().pauseRun('r1');
    expect(startOf().pauses).toHaveLength(1);
    expect(isRunPaused(startOf())).toBe(true);

    await useRoutinesStore.getState().resumeRun('r1');
    expect(isRunPaused(startOf())).toBe(false);

    await useRoutinesStore.getState().pauseRun('r1');
    await useRoutinesStore.getState().toggleStep('r1', 's1');
    expect(startOf().pauses).toHaveLength(2);
    expect(isRunPaused(startOf())).toBe(false);
  });

  it('adds minutes to a step, and keeps them through a start-time correction', async () => {
    useRoutinesStore.setState({ routines: [mk({ id: 'r1' })], loaded: true });
    await useRoutinesStore.getState().setStartTime('r1', new Date().toISOString());
    await useRoutinesStore.getState().extendStep('r1', 's1', 1);
    await useRoutinesStore.getState().extendStep('r1', 's1', 5);
    expect(startOf().extendMs).toEqual({ s1: 6 * 60_000 });
    const earlier = new Date(Date.now() - 10 * 60_000).toISOString();
    await useRoutinesStore.getState().setStartTime('r1', earlier);
    expect(startOf().extendMs).toEqual({ s1: 6 * 60_000 });
  });
});
