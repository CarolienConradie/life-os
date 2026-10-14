import type { Habit } from '@/types';
import {
  addDays,
  dayAmount,
  isPeriodComplete,
  loggedOn,
  periodCompletions,
  resetCelebrated,
  skipOn,
  todayISO,
} from '@/utils';

import {
  selectActiveHabits,
  selectArchivedHabits,
  selectHabitById,
  selectHabitsDoneToday,
  useHabitsStore,
} from './habitsStore';
import { useMilestoneStore } from './milestoneStore';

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

  it('unarchive brings a habit back with its history intact', async () => {
    const h = mk({ id: 'h1', archived: true, completedDates: ['2026-09-01', '2026-09-02'] });
    useHabitsStore.setState({ habits: [h], loaded: true });

    await useHabitsStore.getState().unarchive('h1');
    const back = useHabitsStore.getState().habits[0]!;
    expect(back.archived).toBe(false);
    expect(back.completedDates).toEqual(['2026-09-01', '2026-09-02']);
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

  it('selectArchivedHabits lists only the archived ones', () => {
    expect(selectArchivedHabits(useHabitsStore.getState()).map((h) => h.id)).toEqual(['archived']);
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

describe('streak milestones', () => {
  const today = todayISO();
  const lastSixDays = Array.from({ length: 6 }, (_, i) => addDays(today, -(i + 1)));

  beforeEach(() => {
    resetCelebrated();
    useMilestoneStore.getState().dismiss();
  });

  it('marks the seventh day in a row, once', async () => {
    useHabitsStore.setState({
      habits: [mk({ id: 'h1', name: 'Meditate', completedDates: lastSixDays })],
      loaded: true,
    });
    await useHabitsStore.getState().increment('h1');
    expect(useMilestoneStore.getState().entry).toEqual({
      habitName: 'Meditate',
      mark: 7,
      unit: 'days',
    });

    // Untick and tick again: the same run, the same mark — not twice.
    useMilestoneStore.getState().dismiss();
    await useHabitsStore.getState().decrement('h1');
    await useHabitsStore.getState().increment('h1');
    expect(useMilestoneStore.getState().entry).toBeNull();
  });

  it('says nothing between marks', async () => {
    useHabitsStore.setState({
      habits: [mk({ id: 'h1', completedDates: lastSixDays.slice(0, 4) })],
      loaded: true,
    });
    await useHabitsStore.getState().increment('h1');
    expect(useMilestoneStore.getState().entry).toBeNull();
  });
});

describe('a whole day at once', () => {
  const today = todayISO();
  const lastWeek = addDays(today, -7);

  it('fills a past day to its target in one write, with no tap time claimed', async () => {
    useHabitsStore.setState({
      habits: [mk({ id: 'h1', targetPerPeriod: 8, completedDates: [lastWeek, lastWeek] })],
      loaded: true,
    });
    await useHabitsStore.getState().fillDate('h1', lastWeek);
    const h = useHabitsStore.getState().habits[0]!;
    expect(periodCompletions(h, lastWeek)).toBe(8);
    // Back-dated: logged as done, with no claim about when.
    expect((h.completionLog ?? []).filter((e) => e.date === lastWeek)).toHaveLength(0);
  });

  it('clears a skip when it fills the day, so done and skipped never coexist', async () => {
    useHabitsStore.setState({
      habits: [
        mk({
          id: 'h1',
          skips: [{ date: lastWeek, keepStreak: true, createdAt: `${lastWeek}T09:00:00.000Z` }],
        }),
      ],
      loaded: true,
    });
    await useHabitsStore.getState().fillDate('h1', lastWeek);
    const h = useHabitsStore.getState().habits[0]!;
    expect(isPeriodComplete(h, lastWeek)).toBe(true);
    expect(skipOn(h, lastWeek)).toBeNull();
  });

  it('clears every completion and the skip for one day, and only that day', async () => {
    useHabitsStore.setState({
      habits: [
        mk({
          id: 'h1',
          targetPerPeriod: 3,
          completedDates: [lastWeek, lastWeek, today],
          skips: [{ date: lastWeek, keepStreak: false, createdAt: `${lastWeek}T09:00:00.000Z` }],
        }),
      ],
      loaded: true,
    });
    await useHabitsStore.getState().clearDate('h1', lastWeek);
    const h = useHabitsStore.getState().habits[0]!;
    expect(loggedOn(h, lastWeek)).toBe(false);
    expect(skipOn(h, lastWeek)).toBeNull();
    expect(h.completedDates).toEqual([today]);
  });
});

describe('a measured habit', () => {
  const today = todayISO();
  const measured = (over: Partial<Habit> = {}) =>
    mk({
      id: 'w',
      name: 'Water',
      measure: { kind: 'amount', target: 2000, unit: 'ml' },
      ...over,
    });

  beforeEach(() => {
    resetCelebrated();
    useMilestoneStore.getState().dismiss();
  });

  it('adds amounts up, and completes the day once at the target', async () => {
    useHabitsStore.setState({ habits: [measured()], loaded: true });
    await useHabitsStore.getState().logAmount('w', today, 500);
    let h = useHabitsStore.getState().habits[0]!;
    expect(dayAmount(h, today)).toBe(500);
    expect(isPeriodComplete(h, today)).toBe(false);
    await useHabitsStore.getState().logAmount('w', today, 1500);
    h = useHabitsStore.getState().habits[0]!;
    expect(isPeriodComplete(h, today)).toBe(true);
    expect(h.completedDates).toEqual([today]);
  });

  it('takes off the last amount, not one tap', async () => {
    useHabitsStore.setState({ habits: [measured()], loaded: true });
    await useHabitsStore.getState().logAmount('w', today, 1500);
    await useHabitsStore.getState().logAmount('w', today, 750);
    await useHabitsStore.getState().decrement('w', today);
    const h = useHabitsStore.getState().habits[0]!;
    expect(dayAmount(h, today)).toBe(1500);
    expect(isPeriodComplete(h, today)).toBe(false);
  });

  it('fills what is left when marked done, and clears the amounts with the day', async () => {
    useHabitsStore.setState({ habits: [measured()], loaded: true });
    await useHabitsStore.getState().logAmount('w', today, 600);
    await useHabitsStore.getState().fillDate('w', today);
    let h = useHabitsStore.getState().habits[0]!;
    expect(dayAmount(h, today)).toBe(2000);
    expect(isPeriodComplete(h, today)).toBe(true);
    await useHabitsStore.getState().clearDate('w', today);
    h = useHabitsStore.getState().habits[0]!;
    expect(dayAmount(h, today)).toBe(0);
    expect(h.completedDates).toEqual([]);
  });

  it('celebrates the day a measured run reaches a milestone', async () => {
    const lastSix = Array.from({ length: 6 }, (_, i) => addDays(today, -(i + 1)));
    useHabitsStore.setState({ habits: [measured({ completedDates: lastSix })], loaded: true });
    await useHabitsStore.getState().logAmount('w', today, 2000);
    expect(useMilestoneStore.getState().entry?.mark).toBe(7);
  });

  it('ignores a zero or negative amount', async () => {
    useHabitsStore.setState({ habits: [measured()], loaded: true });
    await useHabitsStore.getState().logAmount('w', today, 0);
    await useHabitsStore.getState().logAmount('w', today, -5);
    expect(useHabitsStore.getState().habits[0]!.amountLog ?? []).toEqual([]);
  });
});

describe('reorder', () => {
  it('writes a dense position for each id, and only for those that changed', async () => {
    useHabitsStore.setState({
      habits: [mk({ id: 'a', sortIndex: 0 }), mk({ id: 'b' }), mk({ id: 'c', sortIndex: 7 })],
      loaded: true,
    });
    const before = useHabitsStore.getState().habits.find((h) => h.id === 'a')!.updatedAt;
    await useHabitsStore.getState().reorder(['a', 'c', 'b']);
    const by = (id: string) => useHabitsStore.getState().habits.find((h) => h.id === id)!;
    expect([by('a').sortIndex, by('c').sortIndex, by('b').sortIndex]).toEqual([0, 1, 2]);
    // Already in place: not rewritten.
    expect(by('a').updatedAt).toBe(before);
  });
});

describe('pausing', () => {
  const today = todayISO();

  it('pauses one habit, and resuming ends the pause yesterday, keeping its days paused', async () => {
    useHabitsStore.setState({ habits: [mk({ id: 'a' })], loaded: true });
    await useHabitsStore.getState().pause('a', addDays(today, -3), null, 'holiday');
    let a = useHabitsStore.getState().habits[0]!;
    expect(a.pauses).toEqual([
      expect.objectContaining({ from: addDays(today, -3), until: null, reason: 'holiday' }),
    ]);
    await useHabitsStore.getState().resume('a');
    a = useHabitsStore.getState().habits[0]!;
    expect(a.pauses![0]!.until).toBe(addDays(today, -1));
  });

  it('pauses every active habit for a holiday, and leaves archived ones alone', async () => {
    useHabitsStore.setState({
      habits: [mk({ id: 'a' }), mk({ id: 'b' }), mk({ id: 'old', archived: true })],
      loaded: true,
    });
    await useHabitsStore.getState().pauseAll(today, addDays(today, 6), 'holiday');
    const by = (id: string) => useHabitsStore.getState().habits.find((h) => h.id === id)!;
    expect(by('a').pauses).toHaveLength(1);
    expect(by('b').pauses).toHaveLength(1);
    expect(by('old').pauses).toBeUndefined();
    await useHabitsStore.getState().resumeAll();
    // Started today, so resuming today drops it rather than leaving a pause
    // that ended yesterday.
    expect(by('a').pauses).toEqual([]);
  });
});

describe('editing a schedule', () => {
  it('dates the change, so the days before it keep the schedule they had', async () => {
    // Made last month: it has a past for the old schedule to keep. (A habit
    // made today has none, and gets only today's entry.)
    const made = `${addDays(todayISO(), -30)}T08:00:00.000Z`;
    useHabitsStore.setState({ habits: [mk({ id: 'a', createdAt: made })], loaded: true });
    await useHabitsStore
      .getState()
      .update('a', { cadence: 'specificDays', scheduleDays: [1, 3, 5] });
    const log = useHabitsStore.getState().habits[0]!.scheduleLog!;
    expect(log.map((e) => e.cadence)).toEqual(['daily', 'specificDays']);
    expect(log[1]!.from).toBe(todayISO());
  });

  it('writes no log for an edit that is not to the schedule', async () => {
    useHabitsStore.setState({ habits: [mk({ id: 'a' })], loaded: true });
    await useHabitsStore.getState().update('a', { name: 'Renamed' });
    expect(useHabitsStore.getState().habits[0]!.scheduleLog).toBeUndefined();
  });
});

describe('timing a minutes habit', () => {
  const minutesHabit = (patch: Partial<Habit> = {}) =>
    mk({ measure: { kind: 'minutes', target: 20, unit: 'min' }, ...patch });
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

  it('logs the minutes from the start time when it stops, and clears the timer', async () => {
    const h = minutesHabit({ timerStartedAt: minutesAgo(25) });
    useHabitsStore.setState({ habits: [h] });
    await useHabitsStore.getState().stopTimer(h.id);
    const after = useHabitsStore.getState().habits[0]!;
    expect(dayAmount(after, todayISO())).toBe(25);
    expect(after.timerStartedAt).toBeUndefined();
    expect(isPeriodComplete(after, todayISO())).toBe(true);
  });

  it('credits the day the session began, whatever day it stops on', async () => {
    const yesterday = addDays(todayISO(), -1);
    const h = minutesHabit({ timerStartedAt: `${yesterday}T12:00:00` });
    useHabitsStore.setState({ habits: [h] });
    // A long one, corrected to what actually happened.
    await useHabitsStore.getState().stopTimer(h.id, 18);
    const after = useHabitsStore.getState().habits[0]!;
    expect(dayAmount(after, yesterday)).toBe(18);
    expect(dayAmount(after, todayISO())).toBe(0);
  });

  it('logs nothing for a tap that never became a session', async () => {
    const h = minutesHabit({ timerStartedAt: new Date(Date.now() - 10_000).toISOString() });
    useHabitsStore.setState({ habits: [h] });
    await useHabitsStore.getState().stopTimer(h.id);
    const after = useHabitsStore.getState().habits[0]!;
    expect(after.amountLog ?? []).toEqual([]);
    expect(after.timerStartedAt).toBeUndefined();
  });

  it('starts only on a minutes habit, and only once', async () => {
    const counted = mk();
    const timed = minutesHabit();
    useHabitsStore.setState({ habits: [counted, timed] });
    await useHabitsStore.getState().startTimer(counted.id);
    await useHabitsStore.getState().startTimer(timed.id);
    const started = useHabitsStore.getState().habits[1]!.timerStartedAt;
    await useHabitsStore.getState().startTimer(timed.id);
    expect(useHabitsStore.getState().habits[0]!.timerStartedAt).toBeUndefined();
    expect(started).toBeDefined();
    expect(useHabitsStore.getState().habits[1]!.timerStartedAt).toBe(started);
  });

  it('discards a timer without logging', async () => {
    const h = minutesHabit({ timerStartedAt: minutesAgo(40) });
    useHabitsStore.setState({ habits: [h] });
    await useHabitsStore.getState().discardTimer(h.id);
    const after = useHabitsStore.getState().habits[0]!;
    expect(after.timerStartedAt).toBeUndefined();
    expect(after.amountLog ?? []).toEqual([]);
  });
});

describe('notes', () => {
  it('sets a day’s note, and a blank one removes it', async () => {
    const h = mk();
    useHabitsStore.setState({ habits: [h] });
    await useHabitsStore.getState().setNote(h.id, todayISO(), '  Short one today ');
    expect(useHabitsStore.getState().habits[0]!.notes).toEqual({ [todayISO()]: 'Short one today' });
    await useHabitsStore.getState().setNote(h.id, todayISO(), '');
    expect(useHabitsStore.getState().habits[0]!.notes).toEqual({});
  });
});
