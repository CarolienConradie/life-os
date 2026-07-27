import type { JournalEntry } from '@/types';

import { mapJournalEntry } from './mappers';
import { supabase } from './supabase';

const TABLE = 'journal_entries';

/**
 * Free-form journal entries. Several per day are fine, so this is append-style
 * (no upsert-by-day); `date` is the local calendar day the entry belongs to.
 */
export const journalService = {
  async list(userId: string): Promise<JournalEntry[]> {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapJournalEntry);
  },

  async create(input: JournalEntry): Promise<JournalEntry> {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        id: input.id,
        user_id: input.userId,
        date: input.date,
        title: input.title ?? null,
        body: input.body,
        created_at: input.createdAt,
        updated_at: input.updatedAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapJournalEntry(data);
  },

  async update(id: string, patch: Partial<JournalEntry>): Promise<JournalEntry> {
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ('title' in patch) payload.title = patch.title ?? null;
    if ('body' in patch) payload.body = patch.body;
    const { data, error } = await supabase
      .from(TABLE)
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapJournalEntry(data);
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
