import { ROUTINE_TEMPLATES } from '@/constants/routineTemplates';
import { useRoutinesStore } from '@/store/routinesStore';
import type { Routine } from '@/types';

import { draftFromRoutine, draftFromTemplate } from './routineDraft';

const morning: Routine = {
  id: 'r1',
  userId: 'local',
  name: 'Morning flow',
  type: 'morning',
  days: [1, 2, 3, 4, 5],
  doneBy: '08:00',
  backupRoutineId: 'r2',
  steps: [
    { id: 'wake', title: 'Wake', durationMinutes: 3, essential: true },
    { id: 'read', title: 'Read', durationMinutes: 15, habit: { id: 'h1', amount: 10 } },
  ],
  completedStepIds: ['wake'],
  active: true,
  createdAt: '2026-01-01T06:00:00.000Z',
  updatedAt: '2026-01-01T06:00:00.000Z',
} as Routine;

describe('draftFromRoutine', () => {
  it('edits a routine as it is', () => {
    const d = draftFromRoutine(morning);
    expect(d.name).toBe('Morning flow');
    expect(d.steps.map((s) => s.key)).toEqual(['wake', 'read']);
    expect(d.timeMode).toBe('doneBy');
    expect(d.timeValue).toBe('08:00');
  });

  it('copies one as a new routine: "(copy)", fresh step ids, the rest kept', () => {
    const d = draftFromRoutine(morning, { copy: true });
    expect(d.name).toBe('Morning flow (copy)');
    expect(d.steps.map((s) => s.key)).not.toContain('wake');
    expect(new Set(d.steps.map((s) => s.key)).size).toBe(2);
    expect(d.steps.map((s) => [s.title, s.durationMinutes, !!s.essential])).toEqual([
      ['Wake', 3, true],
      ['Read', 15, false],
    ]);
    expect(d.steps[1]!.habit).toEqual({ id: 'h1', amount: 10 });
    expect(d).toMatchObject({ days: [1, 2, 3, 4, 5], backupRoutineId: 'r2', timeMode: 'doneBy' });
    // Its own days, not the original's array.
    expect(d.days).not.toBe(morning.days);
  });

  it('saves a copy as a second routine, leaving the first alone', async () => {
    useRoutinesStore.setState({ routines: [morning], loaded: true });
    const d = draftFromRoutine(morning, { copy: true });
    await useRoutinesStore.getState().add({
      name: d.name,
      type: d.type,
      days: d.days,
      doneBy: d.timeValue,
      backupRoutineId: d.backupRoutineId,
      steps: d.steps.map((s) => ({
        title: s.title,
        durationMinutes: s.durationMinutes,
        essential: s.essential,
        habit: s.habit,
      })),
    });
    const routines = useRoutinesStore.getState().routines;
    expect(routines).toHaveLength(2);
    const copy = routines.find((r) => r.id !== 'r1')!;
    expect(copy.name).toBe('Morning flow (copy)');
    expect(copy.completedStepIds).toEqual([]);
    expect(copy.steps.some((s) => s.id === 'wake' || s.id === 'read')).toBe(false);
    expect(routines.find((r) => r.id === 'r1')).toBe(morning);
  });
});

describe('draftFromTemplate', () => {
  it('fills in a template’s name, type, days and steps, each with its own key', () => {
    const t = ROUTINE_TEMPLATES.find((x) => x.id === 'workdayStart')!;
    const d = draftFromTemplate(t);
    expect(d).toMatchObject({ name: 'Workday start-up', type: 'workday', days: [1, 2, 3, 4, 5] });
    expect(d.steps).toHaveLength(t.steps.length);
    expect(new Set(d.steps.map((s) => s.key)).size).toBe(t.steps.length);
    expect(d.days).not.toBe(t.days);
  });
});
