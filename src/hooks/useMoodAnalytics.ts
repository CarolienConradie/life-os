import { useMemo } from 'react';

import { MOOD_LABELS } from '@/constants/mood';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import type { MoodCheckIn } from '@/types';
import { addDays, todayISO, toISODate } from '@/utils';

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

export function useMoodAnalytics() {
  const allCheckIns = useMoodCheckInStore((s) => s.checkIns);

  return useMemo(() => {
    const byDate = new Map<string, MoodCheckIn[]>();
    for (const c of allCheckIns) {
      // The stored **local** calendar day. `timestamp` is UTC, so slicing it
      // files an evening check-in a day late in any negative offset and an
      // after-midnight one a day early — the audit-C2 bug, fixed in the store
      // selector but left standing here.
      const date = c.date;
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

    // Weekly / monthly windows. Both cutoffs and both comparisons are in local
    // calendar days: mixing a UTC-derived cutoff with a UTC timestamp prefix
    // shifted each window by up to a day either side of the boundary.
    const today = todayISO();

    const weekStr = addDays(today, -7);
    const weekMoods = allCheckIns.filter((c) => c.date >= weekStr).map((c) => c.mood);
    const weeklyAvg = weekMoods.length
      ? weekMoods.reduce((s, v) => s + v, 0) / weekMoods.length
      : null;

    const monthAgo = new Date(`${today}T00:00:00`);
    monthAgo.setMonth(monthAgo.getMonth() - 1);
    const monthStr = toISODate(monthAgo);
    const monthMoods = allCheckIns.filter((c) => c.date >= monthStr).map((c) => c.mood);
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
