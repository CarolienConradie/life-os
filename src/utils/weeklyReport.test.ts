import { addDays } from './date';
import { computeWeeklyReport } from './weeklyReport';

const TODAY = '2026-07-15';
const ago = (n: number) => addDays(TODAY, -n);

jest.mock('./date', () => {
  const actual = jest.requireActual('./date');
  return { ...actual, todayISO: () => TODAY };
});

// With TODAY=2026-07-15 (Wed) and default reviewDay=0 (Sun):
// thisWeekEnd = 2026-07-12 (Sun), thisWeekStart = 2026-07-06 (Mon)
// lastWeekEnd = 2026-07-05 (Sun), lastWeekStart = 2026-06-29 (Mon)

type T = Parameters<typeof computeWeeklyReport>;

describe('computeWeeklyReport', () => {
  it('returns zeros when there is no data', () => {
    const r = computeWeeklyReport([], [], [], [], []);
    expect(r.tasksCompleted).toBe(0);
    expect(r.habitsCompleted).toBe(0);
    expect(r.morningEntries).toBe(0);
    expect(r.habitDays).toBe(0);
    expect(r.bestDay).toBeNull();
    expect(r.moodAvg).toBeNull();
  });

  it('counts tasks completed this week and last week', () => {
    const tasks: T[0] = [
      { id: '1', completed: true, completedAt: `${ago(5)}T10:00:00` } as any,
      { id: '2', completed: true, completedAt: `${ago(7)}T10:00:00` } as any,
      { id: '3', completed: true, completedAt: `${ago(11)}T10:00:00` } as any,
      { id: '4', completed: false, completedAt: null } as any,
    ];
    const r = computeWeeklyReport(tasks, [], [], [], []);
    expect(r.tasksCompleted).toBe(2);
    expect(r.tasksCompletedPrior).toBe(1);
    expect(r.tasksDelta).toBe(1);
  });

  it('counts habits completed this week', () => {
    const habits: T[1] = [
      {
        id: 'h1',
        archived: false,
        cadence: 'daily',
        targetPerPeriod: 1,
        completedDates: [ago(5), ago(6)],
      } as any,
      {
        id: 'h2',
        archived: false,
        cadence: 'daily',
        targetPerPeriod: 1,
        completedDates: [ago(5)],
      } as any,
    ];
    const r = computeWeeklyReport([], habits, [], [], []);
    expect(r.habitsCompleted).toBeGreaterThan(0);
    expect(r.habitDays).toBeGreaterThan(0);
  });

  it('counts morning entries this week', () => {
    const morning: T[2] = [
      { id: 'm1', date: ago(3), gratitudeList: ['a'], affirmationsUsed: [] } as any,
      { id: 'm2', date: ago(5), gratitudeList: ['b'], affirmationsUsed: [] } as any,
      { id: 'm3', date: ago(10), gratitudeList: ['c'], affirmationsUsed: [] } as any,
    ];
    const r = computeWeeklyReport([], [], morning, [], []);
    expect(r.morningEntries).toBe(2);
    expect(r.morningEntriesPrior).toBe(1);
  });

  it('counts reflections this week', () => {
    const reflections: T[3] = [
      { id: 'r1', date: ago(3) } as any,
      { id: 'r2', date: ago(5) } as any,
      { id: 'r3', date: ago(6) } as any,
      { id: 'r4', date: ago(10) } as any,
    ];
    const r = computeWeeklyReport([], [], [], reflections, []);
    expect(r.reflectionsDone).toBe(3);
    expect(r.reflectionsDonePrior).toBe(1);
  });

  it('computes mood average from wellness check-ins', () => {
    const checkIns: T[4] = [
      { id: 'w1', date: ago(3), mood: 7, energy: 6, stress: 4 } as any,
      { id: 'w2', date: ago(5), mood: 8, energy: 7, stress: 3 } as any,
      { id: 'w3', date: ago(6), mood: 6, energy: 5, stress: 5 } as any,
      { id: 'w4', date: ago(10), mood: 5, energy: 5, stress: 6 } as any,
    ];
    const r = computeWeeklyReport([], [], [], [], checkIns);
    expect(r.moodAvg).toBeCloseTo(7, 0);
    expect(r.energyAvg).toBeCloseTo(6, 0);
    expect(r.stressAvg).toBeCloseTo(4, 0);
    expect(r.moodAvgPrior).toBeCloseTo(5, 0);
  });

  it('detects the best day for tasks', () => {
    const tasks: T[0] = [
      { id: '1', completed: true, completedAt: `${ago(5)}T10:00:00` } as any,
      { id: '2', completed: true, completedAt: `${ago(5)}T14:00:00` } as any,
      { id: '3', completed: true, completedAt: `${ago(6)}T10:00:00` } as any,
    ];
    const r = computeWeeklyReport(tasks, [], [], [], []);
    expect(r.bestDay).not.toBeNull();
    expect(r.bestDay!.tasks).toBe(2);
  });

  it('tracks gratitude streaks', () => {
    const entries: T[2] = [
      { id: 'm1', date: ago(3), gratitudeList: ['a'], affirmationsUsed: [] } as any,
      { id: 'm2', date: ago(4), gratitudeList: ['b'], affirmationsUsed: [] } as any,
      { id: 'm3', date: ago(5), gratitudeList: ['c'], affirmationsUsed: [] } as any,
    ];
    const r = computeWeeklyReport([], [], entries, [], []);
    expect(r.streakDays.gratitude).toBe(3);
  });

  it('returns a valid week range', () => {
    const r = computeWeeklyReport([], [], [], [], []);
    expect(r.range.thisWeekStart).toBeDefined();
    expect(r.range.thisWeekEnd).toBeDefined();
    expect(r.range.lastWeekStart).toBeDefined();
    expect(r.range.lastWeekEnd).toBeDefined();
  });

  it('uses custom review day', () => {
    const r = computeWeeklyReport([], [], [], [], [], [], [], [], 1);
    expect(r.range.thisWeekEnd).toBe('2026-07-13');
    expect(r.range.thisWeekStart).toBe('2026-07-07');
  });
});
