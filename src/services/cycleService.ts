import type { PeriodEntry } from '@/types';

import { mapPeriodEntry } from './mappers';
import { supabase } from './supabase';

const TABLE = 'period_entries';

export const cycleService = {
  async list(userId: string): Promise<PeriodEntry[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('start_date', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapPeriodEntry);
  },

  async create(input: PeriodEntry): Promise<PeriodEntry> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        // id passed through — client generates a valid UUID v4 so the id is
        // consistent regardless of direct or sync-engine retry.
        id: input.id,
        user_id: input.userId,
        start_date: input.startDate,
        end_date: input.endDate ?? null,
        flow: input.flow ?? null,
        symptoms: input.symptoms,
        notes: input.notes ?? null,
        created_at: input.createdAt,
        updated_at: input.updatedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapPeriodEntry(data);
  },

  async update(id: string, patch: Partial<PeriodEntry>): Promise<PeriodEntry> {
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ('startDate' in patch) payload.start_date = patch.startDate;
    if ('endDate' in patch) payload.end_date = patch.endDate ?? null;
    if ('flow' in patch) payload.flow = patch.flow ?? null;
    if ('symptoms' in patch) payload.symptoms = patch.symptoms;
    if ('notes' in patch) payload.notes = patch.notes ?? null;

    const { data, error } = await supabase
      .from(TABLE)
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapPeriodEntry(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
