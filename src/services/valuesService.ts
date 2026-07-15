import type { CoreValue } from '@/types';

import { mapValue } from './mappers';
import { supabase } from './supabase';

const TABLE = 'core_values';

export const valuesService = {
  async list(userId: string): Promise<CoreValue[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapValue);
  },

  async create(input: CoreValue): Promise<CoreValue> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        // id passed through — client generates a valid UUID v4 so the id is
        // consistent regardless of direct or sync-engine retry.
        id: input.id,
        user_id: input.userId,
        name: input.name,
        sort_order: input.order,
        created_at: input.createdAt,
        updated_at: input.updatedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapValue(data);
  },

  async update(id: string, patch: Partial<CoreValue>): Promise<CoreValue> {
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ('name' in patch) payload.name = patch.name;
    if ('order' in patch) payload.sort_order = patch.order;

    const { data, error } = await supabase
      .from(TABLE)
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapValue(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
