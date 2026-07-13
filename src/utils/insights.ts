import {
  affirmationCategoryLabel,
  categorizeAffirmation,
  GRATITUDE_STOPWORDS,
  intentionScore,
} from '@/constants/mindset';
import type {
  CoreValue,
  Goal,
  Habit,
  ISODateString,
  MorningEntry,
  Reflection,
  Task,
  WellnessCheckIn,
} from '@/types';

import { addDays, shortWeekday, todayISO, toISODate } from './date';
import { goalProgress } from './goals';
import { isPeriodComplete } from './streak';

/**
 * The mindset ↔ behaviour analytics engine. Everything here is pure: it takes
 * the raw daily slices and returns computed streaks, themes, weekly metrics and
 * correlation insights. Screens consume it via `hooks/useInsights`.
 */

export interface AnalyticsInput {
  morning: MorningEntry[];
  checkIns: WellnessCheckIn[];
  tasks: Task[];
  habits: Habit[];
  reflections: Reflection[];
  goals?: Goal[];
  values?: CoreValue[];
}

export interface DayData {
  date: ISODateString;
  hasGratitude: boolean;
  gratitudeCount: number;
  hasIntention: boolean;
  hasAffirmation: boolean;
  affirmationsUsed: string[];
  intention: number | null; // intention-lived score
  mood: number | null;
  energy: number | null;
  focus: number | null;
  stress: number | null;
  tasksCompleted: number;
  habitRatio: number | null;
}

// ── helpers ──────────────────────────────────────────────────────────────────
function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function streakFromDates(active: Set<string>): number {
  let cursor = todayISO();
  if (!active.has(cursor)) cursor = addDays(cursor, -1);
  if (!active.has(cursor)) return 0;
  let n = 0;
  while (active.has(cursor)) {
    n += 1;
    cursor = addDays(cursor, -1);
  }
  return n;
}

/** Build a per-day dataset for the last `days` days (oldest → newest). */
export function buildDayData(input: AnalyticsInput, days: number): DayData[] {
  const morningByDate = new Map(input.morning.map((m) => [m.date, m]));
  const checkInByDate = new Map(input.checkIns.map((c) => [c.date, c]));
  const reflectionByDate = new Map(input.reflections.map((r) => [r.date, r]));
  const activeHabits = input.habits.filter((h) => !h.archived);

  const tasksByDate = new Map<string, number>();
  for (const t of input.tasks) {
    if (t.completed && t.completedAt) {
      const d = toISODate(new Date(t.completedAt));
      tasksByDate.set(d, (tasksByDate.get(d) ?? 0) + 1);
    }
  }

  const today = todayISO();
  const out: DayData[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    const m = morningByDate.get(date);
    const gratitudeCount = m ? m.gratitudeList.filter((g) => g.trim()).length : 0;
    const c = checkInByDate.get(date);
    out.push({
      date,
      hasGratitude: gratitudeCount > 0,
      gratitudeCount,
      hasIntention: !!m && m.dailyIntention.trim().length > 0,
      hasAffirmation: !!m && m.affirmationsUsed.length > 0,
      affirmationsUsed: m?.affirmationsUsed ?? [],
      intention: intentionScore(reflectionByDate.get(date)?.intentionLived),
      mood: c?.mood ?? null,
      energy: c?.energy ?? null,
      focus: c?.focus ?? null,
      stress: c?.stress ?? null,
      tasksCompleted: tasksByDate.get(date) ?? 0,
      habitRatio: activeHabits.length
        ? activeHabits.filter((h) => isPeriodComplete(h, date)).length / activeHabits.length
        : null,
    });
  }
  return out;
}

// ── Gratitude continuity ─────────────────────────────────────────────────────
export interface GratitudeAnalytics {
  streak: number;
  totalEntries: number;
  totalItems: number;
  themes: { theme: string; count: number }[];
}

export function gratitudeAnalytics(morning: MorningEntry[]): GratitudeAnalytics {
  const withGratitude = morning.filter((m) => m.gratitudeList.some((g) => g.trim()));
  const active = new Set(withGratitude.map((m) => m.date));

  const counts = new Map<string, number>();
  let totalItems = 0;
  for (const m of morning) {
    for (const item of m.gratitudeList) {
      const text = item.trim();
      if (!text) continue;
      totalItems += 1;
      for (const word of text.toLowerCase().split(/[^a-z']+/)) {
        if (word.length <= 2 || GRATITUDE_STOPWORDS.has(word)) continue;
        counts.set(word, (counts.get(word) ?? 0) + 1);
      }
    }
  }

  const themes = [...counts.entries()]
    .map(([theme, count]) => ({ theme, count }))
    .filter((t) => t.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    streak: streakFromDates(active),
    totalEntries: withGratitude.length,
    totalItems,
    themes,
  };
}

// ── Affirmation tracking ─────────────────────────────────────────────────────
export interface AffirmationAnalytics {
  streak: number;
  mostUsed: { text: string; count: number }[];
  categories: { id: string; label: string; count: number }[];
  themeInsight: string | null;
}

export function affirmationAnalytics(morning: MorningEntry[]): AffirmationAnalytics {
  const active = new Set(morning.filter((m) => m.affirmationsUsed.length > 0).map((m) => m.date));

  const usage = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  for (const m of morning) {
    for (const text of m.affirmationsUsed) {
      usage.set(text, (usage.get(text) ?? 0) + 1);
      for (const cat of categorizeAffirmation(text)) {
        categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
      }
    }
  }

  const mostUsed = [...usage.entries()]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const categories = [...categoryCounts.entries()]
    .map(([id, count]) => ({ id, label: affirmationCategoryLabel(id), count }))
    .sort((a, b) => b.count - a.count);

  let themeInsight: string | null = null;
  if (categories.length >= 1 && (categories[0]?.count ?? 0) >= 2) {
    const top = categories.slice(0, 2).map((c) => c.label);
    themeInsight =
      top.length === 2
        ? `You often use affirmations related to ${top[0]} and ${top[1]}.`
        : `You often use affirmations related to ${top[0]}.`;
  }

  return { streak: streakFromDates(active), mostUsed, categories, themeInsight };
}

// ── Weekly review ────────────────────────────────────────────────────────────
export interface WeeklyReview {
  moodTrend: (number | null)[];
  stressTrend: (number | null)[];
  moodAvg: number | null;
  stressAvg: number | null;
  moodDelta: number | null;
  stressDelta: number | null;
  gratitudeConsistency: number; // 0–1
  affirmationConsistency: number; // 0–1
  intentionAlignment: number | null; // 0–1
  tasksCompleted: number;
  /** Sum of completed tasks over the prior 7 days (days -14 … -8). */
  tasksCompletedPrior: number;
  /** last7.tasksCompleted − prior7.tasksCompleted */
  tasksDelta: number;
  /** Per-day completion count across the last 7 days (oldest → newest). */
  tasksTrend: number[];
  habitConsistency: number | null; // 0–1
  habitConsistencyPrior: number | null;
  /** habitConsistency − habitConsistencyPrior; null if either week has no
   *  habit data to average. */
  habitConsistencyDelta: number | null;
  /** Per-day habit completion ratio across the last 7 days. Uses null on
   *  days with no active habits so the chart can gap them. */
  habitsTrend: (number | null)[];
}

function avgOf(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v != null);
  return nums.length ? mean(nums) : null;
}

export function weeklyReview(input: AnalyticsInput): WeeklyReview {
  const days = buildDayData(input, 14);
  const last7 = days.slice(7);
  const prior7 = days.slice(0, 7);

  const moodAvg = avgOf(last7.map((d) => d.mood));
  const stressAvg = avgOf(last7.map((d) => d.stress));
  const priorMood = avgOf(prior7.map((d) => d.mood));
  const priorStress = avgOf(prior7.map((d) => d.stress));

  const tasksCompleted = last7.reduce((sum, d) => sum + d.tasksCompleted, 0);
  const tasksCompletedPrior = prior7.reduce((sum, d) => sum + d.tasksCompleted, 0);
  const habitConsistency = avgOf(last7.map((d) => d.habitRatio));
  const habitConsistencyPrior = avgOf(prior7.map((d) => d.habitRatio));

  return {
    moodTrend: last7.map((d) => d.mood),
    stressTrend: last7.map((d) => d.stress),
    moodAvg,
    stressAvg,
    moodDelta: moodAvg != null && priorMood != null ? moodAvg - priorMood : null,
    stressDelta: stressAvg != null && priorStress != null ? stressAvg - priorStress : null,
    gratitudeConsistency: last7.filter((d) => d.hasGratitude).length / 7,
    affirmationConsistency: last7.filter((d) => d.hasAffirmation).length / 7,
    intentionAlignment: avgOf(last7.map((d) => d.intention)),
    tasksCompleted,
    tasksCompletedPrior,
    tasksDelta: tasksCompleted - tasksCompletedPrior,
    tasksTrend: last7.map((d) => d.tasksCompleted),
    habitConsistency,
    habitConsistencyPrior,
    habitConsistencyDelta:
      habitConsistency != null && habitConsistencyPrior != null
        ? habitConsistency - habitConsistencyPrior
        : null,
    habitsTrend: last7.map((d) => d.habitRatio),
  };
}

// ── Insight engine (correlations) ────────────────────────────────────────────
export interface Insight {
  id: string;
  text: string;
  detail: string;
  tone: 'positive' | 'neutral';
}

function compareMean(
  days: DayData[],
  predicate: (d: DayData) => boolean,
  value: (d: DayData) => number | null,
) {
  const withVals: number[] = [];
  const withoutVals: number[] = [];
  for (const d of days) {
    const v = value(d);
    if (v == null) continue;
    (predicate(d) ? withVals : withoutVals).push(v);
  }
  return {
    withMean: withVals.length ? mean(withVals) : null,
    withoutMean: withoutVals.length ? mean(withoutVals) : null,
    nWith: withVals.length,
    nWithout: withoutVals.length,
  };
}

export function computeInsights(input: AnalyticsInput): Insight[] {
  const days = buildDayData(input, 28);
  const insights: Insight[] = [];

  // Gratitude → task completion
  const g = compareMean(
    days,
    (d) => d.hasGratitude,
    (d) => d.tasksCompleted,
  );
  if (g.withMean != null && g.withoutMean != null && g.nWith >= 3 && g.nWithout >= 2) {
    if (g.withMean - g.withoutMean >= 0.5) {
      insights.push({
        id: 'gratitude-tasks',
        text: 'Days with gratitude entries show higher task completion.',
        detail: `~${g.withMean.toFixed(1)} vs ${g.withoutMean.toFixed(1)} tasks completed`,
        tone: 'positive',
      });
    }
  }

  // Morning intention → focus
  const f = compareMean(
    days,
    (d) => d.hasIntention,
    (d) => d.focus,
  );
  if (f.withMean != null && f.withoutMean != null && f.nWith >= 3 && f.nWithout >= 2) {
    if (f.withMean - f.withoutMean >= 0.6) {
      insights.push({
        id: 'intention-focus',
        text: 'Your focus improves when a morning intention is set.',
        detail: `focus ~${f.withMean.toFixed(1)} vs ${f.withoutMean.toFixed(1)} / 10`,
        tone: 'positive',
      });
    }
  }

  // Affirmations → habit consistency
  const a = compareMean(
    days,
    (d) => d.hasAffirmation,
    (d) => d.habitRatio,
  );
  if (a.withMean != null && a.withoutMean != null && a.nWith >= 3 && a.nWithout >= 2) {
    if (a.withMean - a.withoutMean >= 0.1) {
      insights.push({
        id: 'affirmation-habits',
        text: 'Affirmations correlate with stronger habit consistency.',
        detail: `${Math.round(a.withMean * 100)}% vs ${Math.round(a.withoutMean * 100)}% of habits`,
        tone: 'positive',
      });
    }
  }

  // Gratitude → mood
  const m = compareMean(
    days,
    (d) => d.hasGratitude,
    (d) => d.mood,
  );
  if (m.withMean != null && m.withoutMean != null && m.nWith >= 3 && m.nWithout >= 2) {
    if (m.withMean - m.withoutMean >= 0.6) {
      insights.push({
        id: 'gratitude-mood',
        text: 'Gratitude days tend to feel brighter.',
        detail: `mood ~${m.withMean.toFixed(1)} vs ${m.withoutMean.toFixed(1)} / 10`,
        tone: 'positive',
      });
    }
  }

  // Morning intention → habit completion
  const ih = compareMean(
    days,
    (d) => d.hasIntention,
    (d) => d.habitRatio,
  );
  if (ih.withMean != null && ih.withoutMean != null && ih.nWith >= 3 && ih.nWithout >= 2) {
    if (ih.withMean - ih.withoutMean >= 0.1) {
      insights.push({
        id: 'intention-habits',
        text: 'When you set an intention, you complete more habits.',
        detail: `${Math.round(ih.withMean * 100)}% vs ${Math.round(ih.withoutMean * 100)}% of habits`,
        tone: 'positive',
      });
    }
  }

  // Affirmations → mood stability
  const am = compareMean(
    days,
    (d) => d.hasAffirmation,
    (d) => d.mood,
  );
  if (am.withMean != null && am.withoutMean != null && am.nWith >= 3 && am.nWithout >= 2) {
    if (am.withMean - am.withoutMean >= 0.6) {
      insights.push({
        id: 'affirmation-mood',
        text: 'Affirmation consistency supports a steadier mood.',
        detail: `mood ~${am.withMean.toFixed(1)} vs ${am.withoutMean.toFixed(1)} / 10`,
        tone: 'positive',
      });
    }
  }

  return insights;
}

// ── Life Alignment Score ─────────────────────────────────────────────────────
function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function stdev(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(mean(values.map((x) => (x - m) ** 2)));
}

function nums(values: (number | null)[]): number[] {
  return values.filter((v): v is number => v != null);
}

export interface AlignmentComponent {
  key: string;
  label: string;
  value: number; // 0–1 (0 when unavailable)
  available: boolean;
}

export interface LifeAlignment {
  overall: number; // 0–100
  available: boolean;
  components: AlignmentComponent[];
}

/** Fraction of due-dated tasks in the window that were completed. */
function taskCompletionRate(input: AnalyticsInput, days: number): number | null {
  const start = addDays(todayISO(), -(days - 1));
  const due = input.tasks.filter((t) => t.dueDate && t.dueDate >= start && t.dueDate <= todayISO());
  if (due.length === 0) return null;
  return due.filter((t) => t.completed).length / due.length;
}

/**
 * Values alignment — the headline "are your actions serving what you value"
 * signal. Priority-weighted progress on goals laddered to your *top* values
 * (top 3); a top value with no goal counts as 0 (the honest "you value this but
 * aren't pursuing it" signal). Unavailable until at least one goal is laddered
 * to a value, so it never punishes a brand-new user.
 */
function valuesAlignmentScore(input: AnalyticsInput): number | null {
  const values = input.values ?? [];
  const goals = (input.goals ?? []).filter((g) => g.status !== 'archived');
  if (values.length === 0 || !goals.some((g) => g.valueId)) return null;

  const top = values.slice(0, Math.min(3, values.length)); // priority-ordered
  const k = top.length;
  let weightedSum = 0;
  let weightTotal = 0;
  top.forEach((v, i) => {
    const weight = k - i; // top value heaviest
    const vGoals = goals.filter((g) => g.valueId === v.id);
    const vProgress = vGoals.length
      ? mean(vGoals.map((g) => goalProgress(g, input.tasks, input.habits).overall))
      : 0;
    weightedSum += weight * vProgress;
    weightTotal += weight;
  });
  return weightTotal ? clamp01(weightedSum / weightTotal) : null;
}

/**
 * Composite "how aligned are your actions with your mindset" score (0–100).
 * Averages the available components only, so a missing stream lowers confidence
 * rather than silently scoring zero.
 */
export function lifeAlignmentScore(input: AnalyticsInput, days = 14): LifeAlignment {
  const data = buildDayData(input, days);

  const habitConsistency = nums(data.map((d) => d.habitRatio));
  const moodVals = nums(data.map((d) => d.mood));
  const intentionVals = nums(data.map((d) => d.intention));

  const raw: { key: string; label: string; value: number | null }[] = [
    { key: 'values', label: 'Values alignment', value: valuesAlignmentScore(input) },
    {
      key: 'habits',
      label: 'Habit consistency',
      value: habitConsistency.length ? mean(habitConsistency) : null,
    },
    { key: 'tasks', label: 'Task completion', value: taskCompletionRate(input, days) },
    {
      key: 'mood',
      label: 'Mood stability',
      value: moodVals.length >= 2 ? clamp01(1 - stdev(moodVals) / 3) : null,
    },
    {
      key: 'gratitude',
      label: 'Gratitude consistency',
      value: data.filter((d) => d.hasGratitude).length / days,
    },
    {
      key: 'intention',
      label: 'Intention alignment',
      value: intentionVals.length ? mean(intentionVals) : null,
    },
  ];

  const available = raw.filter((c) => c.value != null);
  const overall = available.length
    ? Math.round(mean(available.map((c) => c.value as number)) * 100)
    : 0;

  return {
    overall,
    available: available.length >= 2,
    components: raw.map((c) => ({
      key: c.key,
      label: c.label,
      value: c.value ?? 0,
      available: c.value != null,
    })),
  };
}

// ── Trends + correlation ─────────────────────────────────────────────────────
export interface TrendSeries {
  labels: string[];
  mood: (number | null)[];
  energy: (number | null)[];
  stress: (number | null)[];
  productivity: (number | null)[]; // normalised 0–1
  habitAdherence: (number | null)[]; // 0–1
  mindset: (number | null)[]; // 0–1: share of gratitude/affirmation/intention present
  affirmationCounts: number[];
}

export function trendSeries(input: AnalyticsInput, days = 14): TrendSeries {
  const data = buildDayData(input, days);
  const maxTasks = Math.max(1, ...data.map((d) => d.tasksCompleted));
  return {
    labels: data.map((d) => shortWeekday(d.date)),
    mood: data.map((d) => d.mood),
    energy: data.map((d) => d.energy),
    stress: data.map((d) => d.stress),
    productivity: data.map((d) =>
      d.tasksCompleted > 0 ? Math.min(1, d.tasksCompleted / maxTasks) : 0,
    ),
    habitAdherence: data.map((d) => d.habitRatio),
    mindset: data.map(
      (d) => (Number(d.hasGratitude) + Number(d.hasAffirmation) + Number(d.hasIntention)) / 3,
    ),
    affirmationCounts: data.map((d) => d.affirmationsUsed.length),
  };
}

/** Pearson correlation coefficient; 0 when undefined. */
export function correlation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i += 1) {
    const a = xs[i]! - mx;
    const b = ys[i]! - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  if (dx === 0 || dy === 0) return 0;
  return num / Math.sqrt(dx * dy);
}

export interface MoodProductivity {
  moodNorm: (number | null)[];
  productivityNorm: (number | null)[];
  r: number;
  label: string;
  n: number;
}

export function moodVsProductivity(input: AnalyticsInput, days = 21): MoodProductivity {
  const data = buildDayData(input, days);
  const maxTasks = Math.max(1, ...data.map((d) => d.tasksCompleted));
  const pairs = data.filter((d) => d.mood != null);
  const r = correlation(
    pairs.map((p) => p.mood as number),
    pairs.map((p) => p.tasksCompleted),
  );

  const strength = Math.abs(r);
  const dir = r >= 0 ? 'positive' : 'negative';
  const label =
    pairs.length < 4
      ? 'Not enough data yet'
      : strength >= 0.5
        ? `Strong ${dir} relationship`
        : strength >= 0.25
          ? `Moderate ${dir} relationship`
          : 'Little relationship so far';

  return {
    moodNorm: data.map((d) => (d.mood != null ? (d.mood - 1) / 9 : null)),
    productivityNorm: data.map((d) => Math.min(1, d.tasksCompleted / maxTasks)),
    r,
    label,
    n: pairs.length,
  };
}

/** Daily gratitude item counts keyed by date — for the heatmap. */
export function gratitudeCountByDate(morning: MorningEntry[]): Map<string, number> {
  return new Map(morning.map((m) => [m.date, m.gratitudeList.filter((g) => g.trim()).length]));
}
