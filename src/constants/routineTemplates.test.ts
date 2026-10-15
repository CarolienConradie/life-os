import Ionicons from '@expo/vector-icons/Ionicons';

import { useRoutinesStore } from '@/store/routinesStore';
import { routineLengthMinutes } from '@/utils';

import { ROUTINE_TYPE_BY_ID } from './routines';
import { ROUTINE_TEMPLATES } from './routineTemplates';

describe('routine templates', () => {
  it('are the five the builder offers, each its own', () => {
    expect(ROUTINE_TEMPLATES.map((t) => t.name)).toEqual([
      'Morning reset',
      'Wind-down',
      'Workday start-up',
      'Workday shut-down',
      'Weekly reset',
    ]);
    expect(new Set(ROUTINE_TEMPLATES.map((t) => t.id)).size).toBe(ROUTINE_TEMPLATES.length);
  });

  it.each(ROUTINE_TEMPLATES)('$name: a real icon, type and days', (t) => {
    expect(Ionicons.glyphMap).toHaveProperty(t.icon);
    expect(ROUTINE_TYPE_BY_ID[t.type]).toBeDefined();
    expect(t.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)).toBe(true);
  });

  it.each(ROUTINE_TEMPLATES)('$name: every step a real length, two or three essential', (t) => {
    for (const s of t.steps) {
      expect(s.title.trim()).toBe(s.title);
      expect(Number.isInteger(s.durationMinutes)).toBe(true);
      expect(s.durationMinutes).toBeGreaterThan(0);
    }
    const essential = t.steps.filter((s) => s.essential).length;
    expect(essential).toBeGreaterThanOrEqual(2);
    expect(essential).toBeLessThanOrEqual(3);
    // Essentials only has to leave something out, or it is not a lighter way.
    expect(essential).toBeLessThan(t.steps.length);
  });

  it.each(ROUTINE_TEMPLATES)('$name: its line agrees with its length', (t) => {
    const total = t.steps.reduce((m, s) => m + s.durationMinutes, 0);
    const said: Record<string, number> = {
      morningReset: 50,
      windDown: 38,
      workdayStart: 23,
      workdayShutdown: 24,
      weeklyReset: 105,
    };
    expect(total).toBe(said[t.id]);
  });

  it('each makes a routine the app can run', async () => {
    useRoutinesStore.setState({ routines: [], loaded: true });
    for (const t of ROUTINE_TEMPLATES) {
      await useRoutinesStore.getState().add({
        name: t.name,
        type: t.type,
        days: t.days,
        steps: t.steps,
      });
    }
    const routines = useRoutinesStore.getState().routines;
    expect(routines).toHaveLength(ROUTINE_TEMPLATES.length);
    for (const t of ROUTINE_TEMPLATES) {
      const r = routines.find((x) => x.name === t.name)!;
      expect(r.steps).toHaveLength(t.steps.length);
      expect(new Set(r.steps.map((s) => s.id)).size).toBe(t.steps.length);
      expect(routineLengthMinutes(r)).toBe(t.steps.reduce((m, s) => m + s.durationMinutes, 0));
      expect(r.startTime).toBeUndefined();
      expect(r.doneBy).toBeUndefined();
    }
  });
});
