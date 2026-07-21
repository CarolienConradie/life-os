import type {
  CoreValue,
  Goal,
  Habit,
  ISODateString,
  MorningEntry,
  Reflection,
  Routine,
  Task,
  WellnessCheckIn,
} from '@/types';

import { addDays, todayISO, toISODate } from './date';
import { isPeriodComplete } from './streak';

export interface WeekRange {
  thisWeekStart: ISODateString;
  thisWeekEnd: ISODateString;
  lastWeekStart: ISODateString;
  lastWeekEnd: ISODateString;
}

export interface WeeklyReport {
  range: WeekRange;
  tasksCompleted: number;
  tasksCompletedPrior: number;
  tasksDelta: number;
  habitsCompleted: number;
  habitsCompletedPrior: number;
  habitDays: number;
  habitDaysPrior: number;
  habitConsistency: number | null;
  habitConsistencyPrior: number | null;
  morningEntries: number;
  morningEntriesPrior: number;
  reflectionsDone: number;
  reflectionsDonePrior: number;
  wellnessCheckIns: number;
  wellnessCheckInsPrior: number;
  moodAvg: number | null;
  moodAvgPrior: number | null;
  energyAvg: number | null;
  stressAvg: number | null;
  bestDay: { date: ISODateString; tasks: number } | null;
  streakDays: { gratitude: number; affirmation: number };
}

function countInRange<T extends { date?: string }>(
  items: T[],
  start: ISODateString,
  end: ISODateString,
): number {
  return items.filter((i) => i.date && i.date >= start && i.date <= end).length;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function weekRange(today: Date, reviewDay: number): WeekRange {
  const todayDow = today.getDay();
  const diff = (todayDow - reviewDay + 7) % 7;
  const thisWeekEnd = new Date(today);
  thisWeekEnd.setDate(today.getDate() - diff);
  const thisWeekStart = new Date(thisWeekEnd);
  thisWeekStart.setDate(thisWeekEnd.getDate() - 6);

  const lastWeekStart = new Date(thisWeekStart);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);
  const lastWeekEnd = new Date(thisWeekEnd);
  lastWeekEnd.setDate(lastWeekEnd.getDate() - 7);

  return {
    thisWeekStart: toISODate(thisWeekStart),
    thisWeekEnd: toISODate(thisWeekEnd),
    lastWeekStart: toISODate(lastWeekStart),
    lastWeekEnd: toISODate(lastWeekEnd),
  };
}

export function computeWeeklyReport(
  tasks: Task[],
  habits: Habit[],
  morning: MorningEntry[],
  reflections: Reflection[],
  checkIns: WellnessCheckIn[],
  _goals?: Goal[],
  _values?: CoreValue[],
  _routines?: Routine[],
  reviewDay = 0,
  /**
   * "Now" for the report window. Defaults to the wall clock, but is injectable
   * so callers (and tests) can pin it. Previously this read `new Date()`
   * internally, which made the week window a hidden time dependency: the unit
   * tests mocked `todayISO()` and had no effect, so they silently drifted and
   * broke outright whenever the real date landed on the review day.
   */
  now: Date = new Date(`${todayISO()}T00:00:00`),
): WeeklyReport {
  const range = weekRange(now, reviewDay);

  const tasksCompleted = tasks.filter(
    (t) =>
      t.completed &&
      t.completedAt &&
      t.completedAt >= range.thisWeekStart &&
      t.completedAt <= range.thisWeekEnd + 'T23:59:59',
  ).length;
  const tasksCompletedPrior = tasks.filter(
    (t) =>
      t.completed &&
      t.completedAt &&
      t.completedAt >= range.lastWeekStart &&
      t.completedAt <= range.lastWeekEnd + 'T23:59:59',
  ).length;

  const activeHabits = habits.filter((h) => !h.archived);
  const thisWeekDates: ISODateString[] = [];
  let cursor = range.thisWeekStart;
  while (cursor <= range.thisWeekEnd) {
    thisWeekDates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  const lastWeekDates: ISODateString[] = [];
  cursor = range.lastWeekStart;
  while (cursor <= range.lastWeekEnd) {
    lastWeekDates.push(cursor);
    cursor = addDays(cursor, 1);
  }

  const habitsCompleted = activeHabits.reduce(
    (sum, h) => sum + thisWeekDates.filter((d) => isPeriodComplete(h, d)).length,
    0,
  );
  const habitsCompletedPrior = activeHabits.reduce(
    (sum, h) => sum + lastWeekDates.filter((d) => isPeriodComplete(h, d)).length,
    0,
  );

  const habitDays = thisWeekDates.filter((d) =>
    activeHabits.some((h) => isPeriodComplete(h, d)),
  ).length;
  const habitDaysPrior = lastWeekDates.filter((d) =>
    activeHabits.some((h) => isPeriodComplete(h, d)),
  ).length;

  const habitConsistency =
    activeHabits.length > 0
      ? thisWeekDates
          .map(
            (d) => activeHabits.filter((h) => isPeriodComplete(h, d)).length / activeHabits.length,
          )
          .reduce((a, b) => a + b, 0) / thisWeekDates.length
      : null;
  const habitConsistencyPrior =
    activeHabits.length > 0
      ? lastWeekDates
          .map(
            (d) => activeHabits.filter((h) => isPeriodComplete(h, d)).length / activeHabits.length,
          )
          .reduce((a, b) => a + b, 0) / lastWeekDates.length
      : null;

  const morningEntries = countInRange(morning, range.thisWeekStart, range.thisWeekEnd);
  const morningEntriesPrior = countInRange(morning, range.lastWeekStart, range.lastWeekEnd);
  const reflectionsDone = countInRange(reflections, range.thisWeekStart, range.thisWeekEnd);
  const reflectionsDonePrior = countInRange(reflections, range.lastWeekStart, range.lastWeekEnd);
  const wellnessCheckIns = countInRange(checkIns, range.thisWeekStart, range.thisWeekEnd);
  const wellnessCheckInsPrior = countInRange(checkIns, range.lastWeekStart, range.lastWeekEnd);

  // Mood/energy/stress averages
  const thisWeekMoods = checkIns
    .filter(
      (c) =>
        c.date && c.date >= range.thisWeekStart && c.date <= range.thisWeekEnd && c.mood != null,
    )
    .map((c) => c.mood as number);
  const priorWeekMoods = checkIns
    .filter(
      (c) =>
        c.date && c.date >= range.lastWeekStart && c.date <= range.lastWeekEnd && c.mood != null,
    )
    .map((c) => c.mood as number);
  const moodAvg = mean(thisWeekMoods);
  const moodAvgPrior = mean(priorWeekMoods);

  const thisWeekEnergy = checkIns
    .filter(
      (c) =>
        c.date && c.date >= range.thisWeekStart && c.date <= range.thisWeekEnd && c.energy != null,
    )
    .map((c) => c.energy as number);
  const energyAvg = mean(thisWeekEnergy);

  const thisWeekStress = checkIns
    .filter(
      (c) =>
        c.date && c.date >= range.thisWeekStart && c.date <= range.thisWeekEnd && c.stress != null,
    )
    .map((c) => c.stress as number);
  const stressAvg = mean(thisWeekStress);

  // Best day for tasks
  const tasksByDate = new Map<ISODateString, number>();
  for (const t of tasks) {
    if (t.completed && t.completedAt) {
      const d = toISODate(new Date(t.completedAt));
      if (d >= range.thisWeekStart && d <= range.thisWeekEnd) {
        tasksByDate.set(d, (tasksByDate.get(d) ?? 0) + 1);
      }
    }
  }
  let bestDay: { date: ISODateString; tasks: number } | null = null;
  for (const [date, count] of tasksByDate) {
    if (!bestDay || count > bestDay.tasks) bestDay = { date, tasks: count };
  }

  // Streaks
  const gratitudeActive = new Set(
    morning.filter((m) => m.gratitudeList.some((g) => g.trim())).map((m) => m.date),
  );
  const affirmationActive = new Set(
    morning.filter((m) => m.affirmationsUsed.length > 0).map((m) => m.date),
  );

  function streakFromDates(active: Set<string>, endDate: ISODateString): number {
    let cursor = endDate;
    let n = 0;
    while (active.has(cursor)) {
      n += 1;
      cursor = addDays(cursor, -1);
    }
    return n;
  }

  const streakDays = {
    gratitude: streakFromDates(gratitudeActive, range.thisWeekEnd),
    affirmation: streakFromDates(affirmationActive, range.thisWeekEnd),
  };

  return {
    range,
    tasksCompleted,
    tasksCompletedPrior,
    tasksDelta: tasksCompleted - tasksCompletedPrior,
    habitsCompleted,
    habitsCompletedPrior,
    habitDays,
    habitDaysPrior,
    habitConsistency,
    habitConsistencyPrior,
    morningEntries,
    morningEntriesPrior,
    reflectionsDone,
    reflectionsDonePrior,
    wellnessCheckIns,
    wellnessCheckInsPrior,
    moodAvg,
    moodAvgPrior,
    energyAvg,
    stressAvg,
    bestDay,
    streakDays,
  };
}
