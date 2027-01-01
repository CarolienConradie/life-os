import type { HealthDay } from '@/types';
import type { HealthDayRow } from '@/types/database';

import { listAll } from './listAll';
import { mapHealthDay } from './mappers';
import { supabase } from './supabase';

export interface HealthLink {
  createdAt: string;
  /** When health data last arrived. Null until the first sending. */
  lastUsedAt: string | null;
  /** What the last sending carried that LifeOS has no use for yet. */
  skipped: string[];
}

/**
 * Health days and the key that lets a phone send them (migration 0073).
 *
 * The days are only ever read here: the `health-in` function writes them.
 */
export const healthService = {
  async list(userId: string): Promise<HealthDay[]> {
    const rows = await listAll<HealthDayRow>('health_days', userId, {
      column: 'date',
      ascending: false,
    });
    return rows.map(mapHealthDay);
  },

  /** Null when no key was made. */
  async link(userId: string): Promise<HealthLink | null> {
    const { data, error } = await supabase
      .from('health_keys')
      .select('created_at, last_used_at, skipped')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data
      ? { createdAt: data.created_at, lastUsedAt: data.last_used_at, skipped: data.skipped ?? [] }
      : null;
  },

  /** A new key, replacing any earlier one. The server keeps only its hash, so
   *  this is the one time it can be read. */
  async createKey(): Promise<string> {
    const { data, error } = await supabase.rpc('create_health_key');
    if (error) throw new Error(error.message);
    return data as string;
  },

  async removeKey(userId: string): Promise<void> {
    const { error } = await supabase.from('health_keys').delete().eq('user_id', userId);
    if (error) throw new Error(error.message);
  },

  /** Every health day, for good. */
  async clear(userId: string): Promise<void> {
    const { error } = await supabase.from('health_days').delete().eq('user_id', userId);
    if (error) throw new Error(error.message);
  },
};
