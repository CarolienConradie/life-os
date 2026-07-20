import { useMemo } from 'react';

import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import type { Emotion, MoodCheckIn } from '@/types';

export interface MoodFrequency {
  label: string;
  count: number;
  share: number;
}

export interface CauseFrequency {
  cause: string;
  count: number;
}

export interface DayRating {
  date: string;
  avgMood: number;
  count: number;
}

const MOOD_LABELS: Record<number, string> = {
  1: 'Rough',
  2: 'Low',
  3: 'Okay',
  4: 'Good',
  5: 'Great',
};

export function useMoodAnalytics() {
  const allCheckIns = useMoodCheckInStore((s) => s.checkIns);

  return useMemo(() => {
    const byDate = new Map<string, MoodCheckIn[]>();
    for (const c of allCheckIns) {
      const date = c.timestamp.slice(0, 10);
      const list = byDate.get(date) ?? [];
      list.push(c);
      byDate.set(date, list);
    }

    // Mood frequency (how often each mood was picked)
    const moodCounts: Record<number, number> = {};
    for (const c of allCheckIns) {
      moodCounts[c.mood] = (moodCounts[c.mood] ?? 0) + 1;
    }
    const total = allCheckIns.length;
    const moodFrequencies: MoodFrequency[] = Object.entries(moodCounts)
      .map(([val, count]) => ({
        label: MOOD_LABELS[Number(val)] ?? `Level ${val}`,
        count,
        share: total > 0 ? count / total : 0,
      }))
      .sort((a, b) => b.share - a.share);

    // Cause frequency
    const causeCounts: Record<string, number> = {};
    for (const c of allCheckIns) {
      if (c.cause) causeCounts[c.cause] = (causeCounts[c.cause] ?? 0) + 1;
    }
    const causeFrequencies: CauseFrequency[] = Object.entries(causeCounts)
      .map(([cause, count]) => ({ cause, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Daily averages — best / worst days
    const dayRatings: DayRating[] = [];
    for (const [date, entries] of byDate) {
      const sum = entries.reduce((s, e) => s + e.mood, 0);
      dayRatings.push({ date, avgMood: sum / entries.length, count: entries.length });
    }
    dayRatings.sort((a, b) => b.avgMood - a.avgMood);
    const bestDays = dayRatings.slice(0, 3);
    const worstDays = dayRatings.slice(-3).reverse();

    // Emotional stability = 1 - (variance / maxVariance). Higher = more stable.
    const moods = allCheckIns.map((c) => c.mood);
    const mean = moods.reduce((s, v) => s + v, 0) / (moods.length || 1);
    const variance = moods.reduce((s, v) => s + (v - mean) ** 2, 0) / (moods.length || 1);
    const stability = Math.max(0, Math.min(1, 1 - variance / 4));

    // Weekly average
    const now = new Date();
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    const weekStr = weekAgo.toISOString().slice(0, 10);
    const weekMoods = allCheckIns.filter((c) => c.timestamp >= weekStr).map((c) => c.mood);
    const weeklyAvg = weekMoods.length
      ? weekMoods.reduce((s, v) => s + v, 0) / weekMoods.length
      : null;

    // Monthly average
    const monthAgo = new Date(now);
    monthAgo.setMonth(monthAgo.getMonth() - 1);
    const monthStr = monthAgo.toISOString().slice(0, 10);
    const monthMoods = allCheckIns.filter((c) => c.timestamp >= monthStr).map((c) => c.mood);
    const monthlyAvg = monthMoods.length
      ? monthMoods.reduce((s, v) => s + v, 0) / monthMoods.length
      : null;

    return {
      totalCheckIns: allCheckIns.length,
      moodFrequencies,
      causeFrequencies,
      bestDays,
      worstDays,
      stability,
      weeklyAvg,
      monthlyAvg,
    };
  }, [allCheckIns]);
}
