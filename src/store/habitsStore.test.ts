import type { Habit } from '@/types';
import { isPeriodComplete, loggedOn, periodCompletions, skipOn, todayISO } from '@/utils';

import {
  selectActiveHabits,
  selectHabitById,
  selectHabitsDoneToday,
  useHabitsStore,
} from './habitsStore';

function mk(patch: Partial<Habit> = {}): Habit {
  const now = new Date().toISOString();
  return {
    id: `habit_${Math.random().toString(36).slice(2)}`,
    userId: 'local',
    name: 'Read',
    description: undefined,
    icon: 'book-outline',
    color: '#7A8B6F',
    category: 'growth',
    cadence: 'daily',
    targetPerPeriod: 1,
    scheduleDays: undefined,
    intervalDays: undefined,
    intervalStartDate: undefined,
    monthDay: undefined,
    nthWeek: undefined,
    nthWeekday: undefined,
    completedDates: [],
    reminderEnabled: false,
    reminderTime: undefined,
    reminderWeekday: undefined,
    linkedGoalIds: undefined,
    skips: undefined,
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...patch,
  } as Habit;
}

beforeEach(() => {
  useHabitsStore.setState({ habits: [], loaded: true });
});

describe('habits mutations', () => {
  it('add appends a habit and stamps timestamps', async () => {
    await useHabitsStore.getState().add({
      name: 'Meditate',
      icon: 'flower-outline',
      color: '#7A8B6F',
      category: 'growth',
      cadence: 'daily',
      targetPerPeriod: 1,
    });
    const habits = useHabitsStore.getState().habits;
    expect(habits).toHaveLength(1);
    expect(habits[0]!.name).toBe('Meditate');
    expect(habits[0]!.archived).toBe(false);
    expect(habits[0]!.completedDates).toEqual([]);
  });

  it('add keeps a unit only for multi-count habits', async () => {
    await useHabitsStore.getState().add({
      name: 'Water',
      icon: 'water-outline',
      color: '#7A8B6F',
      category: 'health',
      cadence: 'daily',
      targetPerPeriod: 8,
      unit: 'glasses',
    });
    await useHabitsStore.getState().add({
      name: 'Meditate',
      icon: 'flower-outline',
      color: '#7A8B6F',
      category: 'growth',
      cadence: 'daily',
      targetPerPeriod: 1,
      unit: 'min', // single-target: unit is dropped
    });
    const [water, meditate] = useHabitsStore.getState().habits;
    expect(water!.unit).toBe('glasses');
    expect(meditate!.unit).toBeUndefined();
  });

  it('toggleToday adds today when incomplete, removes it when complete', async () => {
    const h = mk({ id: 'h1' });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().toggleToday('h1');
    expect(loggedOn(useHabitsStore.getState().habits[0]!, todayISO())).toBe(true);

    await useHabitsStore.getState().toggleToday('h1');
    expect(loggedOn(useHabitsStore.getState().habits[0]!, todayISO())).toBe(false);
  });

  it('toggleDate works for arbitrary dates without touching other days', async () => {
    const yesterday = '2026-07-06';
    const today = todayISO();
    const h = mk({ id: 'h1', completedDates: [today] });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().toggleDate('h1', yesterday);
    const after = useHabitsStore.getState().habits[0]!;
    expect(after.completedDates).toContain(today);
    expect(after.completedDates).toContain(yesterday);
  });

  it('markComplete / undoComplete round-trip today', async () => {
    const h = mk({ id: 'h1' });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().markComplete('h1');
    expect(isPeriodComplete(useHabitsStore.getState().habits[0]!, todayISO())).toBe(true);

    await useHabitsStore.getState().undoComplete('h1');
    expect(isPeriodComplete(useHabitsStore.getState().habits[0]!, todayISO())).toBe(false);
  });

  it('increment caps at the daily target and decrement floors at zero', async () => {
    const today = todayISO();
    const h = mk({ id: 'h1', targetPerPeriod: 3 });
    useHabitsStore.setState({ habits: [h], loaded: true });
    const store = () => useHabitsStore.getState();

    await store().increment('h1');
    await store().increment('h1');
    expect(periodCompletions(store().habits[0]!, today)).toBe(2);
    expect(isPeriodComplete(store().habits[0]!, today)).toBe(false);

    await store().increment('h1');
    expect(periodCompletions(store().habits[0]!, today)).toBe(3);
    expect(isPeriodComplete(store().habits[0]!, today)).toBe(true);

    // Capped: a fourth increment must not overshoot the target.
    await store().increment('h1');
    expect(periodCompletions(store().habits[0]!, today)).toBe(3);

    await store().decrement('h1');
    expect(periodCompletions(store().habits[0]!, today)).toBe(2);

    // Floored: draining past zero is a no-op, never negative.
    await store().decrement('h1');
    await store().decrement('h1');
    await store().decrement('h1');
    expect(periodCompletions(store().habits[0]!, today)).toBe(0);
  });

  it('logSkip clears completions for that date and adds a skip entry', async () => {
    const today = todayISO();
    const h = mk({ id: 'h1', completedDates: [today] });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().logSkip('h1', today, true, 'travel day');
    const after = useHabitsStore.getState().habits[0]!;
    expect(after.completedDates).not.toContain(today);
    expect(skipOn(after, today)).toBe('excused');
    expect(after.skips?.[0]?.note).toBe('travel day');
  });

  it('completing a skipped day clears the skip (mutually exclusive)', async () => {
    // The "it comes back" bug: a completion and a skip could coexist, so the
    // skip resurfaced on other screens. Completing must strip the skip.
    const today = todayISO();
    const h = mk({ id: 'h1' });
    useHabitsStore.setState({ habits: [h], loaded: true });
    const store = () => useHabitsStore.getState();

    await store().logSkip('h1', today, true);
    expect(skipOn(store().habits[0]!, today)).toBe('excused');

    await store().increment('h1');
    const after = store().habits[0]!;
    expect(skipOn(after, today)).toBeNull();
    expect(isPeriodComplete(after, today)).toBe(true);
  });

  it('toggleDate completion also clears a same-day skip', async () => {
    const today = todayISO();
    const h = mk({ id: 'h1' });
    useHabitsStore.setState({ habits: [h], loaded: true });
    const store = () => useHabitsStore.getState();

    await store().logSkip('h1', today, false);
    await store().toggleDate('h1', today);
    const after = store().habits[0]!;
    expect(skipOn(after, today)).toBeNull();
    expect(isPeriodComplete(after, today)).toBe(true);
  });

  it('clearSkip removes the skip, returning the day to pending', async () => {
    const today = todayISO();
    const h = mk({ id: 'h1' });
    useHabitsStore.setState({ habits: [h], loaded: true });
    const store = () => useHabitsStore.getState();

    await store().logSkip('h1', today, true);
    await store().clearSkip('h1', today);
    const after = store().habits[0]!;
    expect(skipOn(after, today)).toBeNull();
    expect(isPeriodComplete(after, today)).toBe(false);
  });

  it('logSkip with keepStreak=false records an owned miss', async () => {
    const today = todayISO();
    const h = mk({ id: 'h1' });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().logSkip('h1', today, false);
    expect(skipOn(useHabitsStore.getState().habits[0]!, today)).toBe('miss');
  });

  it('clearSkip removes any skip on the given date', async () => {
    const today = todayISO();
    const h = mk({
      id: 'h1',
      skips: [{ date: today, keepStreak: true, createdAt: new Date().toISOString() }],
    });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().clearSkip('h1', today);
    expect(useHabitsStore.getState().habits[0]!.skips ?? []).toHaveLength(0);
  });

  it('archive flips the archived flag', async () => {
    const h = mk({ id: 'h1' });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().archive('h1');
    expect(useHabitsStore.getState().habits[0]!.archived).toBe(true);
  });

  it('remove deletes and restore reinserts', async () => {
    const h = mk({ id: 'h1', name: 'gone' });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().remove('h1');
    expect(useHabitsStore.getState().habits).toHaveLength(0);

    await useHabitsStore.getState().restore(h);
    expect(useHabitsStore.getState().habits.find((x) => x.id === 'h1')).toBeDefined();
  });
});

describe('habits selectors', () => {
  const today = todayISO();

  beforeEach(() => {
    useHabitsStore.setState({
      habits: [
        mk({ id: 'active-empty', name: 'A' }),
        mk({ id: 'active-done', name: 'B', completedDates: [today] }),
        mk({ id: 'archived', name: 'C', archived: true, completedDates: [today] }),
      ],
      loaded: true,
    });
  });

  it('selectActiveHabits excludes archived', () => {
    const ids = selectActiveHabits(useHabitsStore.getState()).map((h) => h.id);
    expect(ids.sort()).toEqual(['active-done', 'active-empty']);
  });

  it('selectHabitsDoneToday includes only unarchived + done', () => {
    const ids = selectHabitsDoneToday(useHabitsStore.getState()).map((h) => h.id);
    expect(ids).toEqual(['active-done']);
  });

  it('selectHabitById returns null when no match', () => {
    expect(selectHabitById('missing')(useHabitsStore.getState())).toBeNull();
    expect(selectHabitById('active-empty')(useHabitsStore.getState())?.name).toBe('A');
  });
});

describe('completion times — what completedDates could never say', () => {
  const today = todayISO();
  const logOf = (id: string) =>
    useHabitsStore.getState().habits.find((h) => h.id === id)!.completionLog ?? [];

  it('stamps a time when a habit is completed today', async () => {
    const h = mk();
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().toggleDate(h.id, today);

    expect(logOf(h.id)).toHaveLength(1);
    expect(logOf(h.id)[0]!.date).toBe(today);
    expect(Number.isNaN(Date.parse(logOf(h.id)[0]!.at))).toBe(false);
  });

  it('records no time for a back-dated completion', async () => {
    // Ticking Tuesday off on Thursday is a real completion, but "now" is
    // Thursday and says nothing about when Tuesday happened. An invented hour
    // is worse than no hour.
    const h = mk();
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().toggleDate(h.id, '2026-08-01');

    const stored = useHabitsStore.getState().habits.find((x) => x.id === h.id)!;
    expect(stored.completedDates).toEqual(['2026-08-01']);
    expect(stored.completionLog ?? []).toEqual([]);
  });

  it('keeps one entry per completion on a multi-count habit', async () => {
    const h = mk({ targetPerPeriod: 3 });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().increment(h.id);
    await useHabitsStore.getState().increment(h.id);

    expect(logOf(h.id)).toHaveLength(2);
  });

  it('drops the entry again when a completion is undone', async () => {
    const h = mk({ targetPerPeriod: 3 });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().increment(h.id);
    await useHabitsStore.getState().increment(h.id);
    await useHabitsStore.getState().decrement(h.id);

    expect(logOf(h.id)).toHaveLength(1);
    expect(
      useHabitsStore.getState().habits.find((x) => x.id === h.id)!.completedDates,
    ).toHaveLength(1);
  });

  it('leaves older undated completions alone', async () => {
    // Everything logged before migration 0043 has no time and never will.
    // Completing today must not backfill them.
    const h = mk({ completedDates: ['2026-08-01', '2026-08-02'] });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().toggleDate(h.id, today);

    expect(logOf(h.id).map((c) => c.date)).toEqual([today]);
  });
});
