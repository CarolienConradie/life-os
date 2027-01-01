import Ionicons from '@expo/vector-icons/Ionicons';

import { useHabitsStore } from '@/store/habitsStore';
import { isQuitHabit, todayISO, toISODate } from '@/utils';

import { cadenceLabel, HABIT_CATEGORY_BY_ID } from './habits';
import { HABIT_TEMPLATES } from './habitTemplates';

describe('habit templates', () => {
  it('are a handful, each its own', () => {
    expect(HABIT_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    expect(new Set(HABIT_TEMPLATES.map((t) => t.id)).size).toBe(HABIT_TEMPLATES.length);
  });

  it.each(HABIT_TEMPLATES)('$name: a real icon, category and schedule', (t) => {
    expect(Ionicons.glyphMap).toHaveProperty(t.icon);
    expect(HABIT_CATEGORY_BY_ID[t.category]).toBeDefined();
    if (t.measure) expect(t.measure.target).toBeGreaterThan(0);
    if (t.cadence === 'specificDays') expect(t.scheduleDays?.length).toBeGreaterThan(0);
    expect(cadenceLabel(t)).toBeTruthy();
  });

  it('each makes a habit the app can keep', async () => {
    useHabitsStore.setState({ habits: [], loaded: true });
    for (const t of HABIT_TEMPLATES) {
      await useHabitsStore.getState().add({
        name: t.name,
        icon: t.icon,
        color: HABIT_CATEGORY_BY_ID[t.category]!.color,
        category: t.category,
        cadence: t.cadence,
        targetPerPeriod: t.targetPerPeriod,
        measure: t.measure,
        scheduleDays: t.scheduleDays,
        kind: t.kind,
        allowance: t.allowance,
        reminderTime: t.reminderTime,
      });
    }
    const habits = useHabitsStore.getState().habits;
    expect(habits).toHaveLength(HABIT_TEMPLATES.length);
    // The one to break is one; the rest are built, and dated today.
    expect(habits.filter(isQuitHabit).map((h) => h.name)).toEqual(['No phone in bed']);
    // Dated by the day here: `createdAt` is in UTC, whose day, and on New Year's
    // Eve whose year, can be another one.
    expect(habits.map((h) => toISODate(new Date(h.createdAt)))).toEqual(
      HABIT_TEMPLATES.map(() => todayISO()),
    );
  });
});
