import type { MoodCheckIn } from '@/types';

import { mapMoodCheckIn } from './mappers';
import { supabase } from './supabase';

const TABLE = 'mood_check_ins';

/**
 * Mood check-ins are **append-only** — several per day are expected and each is
 * a distinct moment, so there's no upsert-by-day here (unlike morning and
 * reflection). `date` carries the local calendar day; `logged_at` the instant.
 */
export const moodService = {
  async list(userId: string): Promise<MoodCheckIn[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('logged_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapMoodCheckIn);
  },

  async create(input: MoodCheckIn): Promise<MoodCheckIn> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        // Client-generated UUID v4, so a direct write and a queued retry can't
        // create two rows for the same check-in.
        id: input.id,
        user_id: input.userId,
        date: input.date,
        logged_at: input.timestamp,
        mood: input.mood,
        mood_scale: input.moodScale,
        emotions: input.emotions,
        emotion_levels: input.emotionLevels ?? {},
        energy: input.energy ?? null,
        stress: input.stress ?? null,
        note: input.note ?? null,
        cause: input.cause ?? null,
        action: input.action ?? null,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapMoodCheckIn(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
