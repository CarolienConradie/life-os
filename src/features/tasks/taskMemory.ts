import type { Task } from '@/types';

/**
 * Tasks added before, offered again as a title is typed. The same few errands
 * come round at no fixed interval, so a repeat doesn't fit them, and each one
 * was typed and filed under its list from scratch every time.
 */
export interface RememberedTask {
  /** The title, folded, so "Groceries" and "groceries " are one task. */
  key: string;
  /** As last written. */
  title: string;
  /** Where it was last filed. */
  category: string;
  section?: string;
  times: number;
  lastAt: string;
  /** One is still open: picking it would add a second. */
  open: boolean;
}

const fold = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Every one-off by title, newest details kept. A repeat brings itself back. */
export function rememberTasks(tasks: Task[]): RememberedTask[] {
  const byKey = new Map<string, RememberedTask>();
  for (const t of tasks) {
    const key = fold(t.title);
    if (t.recurrence !== 'none' || !key) continue;
    const seen = byKey.get(key);
    const newest = !seen || t.createdAt > seen.lastAt;
    byKey.set(key, {
      key,
      title: newest ? t.title.trim() : seen.title,
      category: newest ? t.category : seen.category,
      section: newest ? t.section : seen.section,
      times: (seen?.times ?? 0) + 1,
      lastAt: newest ? t.createdAt : seen.lastAt,
      open: (seen?.open ?? false) || !t.completed,
    });
  }
  return [...byKey.values()];
}

/** Two letters before anything is offered: one matches half of everything. */
const MIN_TYPED = 2;

/**
 * The remembered tasks `typed` could be the start of, by its first word or a
 * later one: titles that begin with it first, then the most often added.
 * `chosen` is the list already picked, so a task typed out in full and filed
 * where it belongs isn't offered back.
 */
export function suggestTasks(
  remembered: RememberedTask[],
  typed: string,
  chosen?: string,
  limit = 3,
): RememberedTask[] {
  const q = fold(typed);
  if (q.length < MIN_TYPED) return [];
  return remembered
    .filter((r) => r.key.startsWith(q) || r.key.includes(` ${q}`))
    .filter((r) => !(r.key === q && r.category === chosen))
    .sort(
      (a, b) =>
        Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)) ||
        b.times - a.times ||
        b.lastAt.localeCompare(a.lastAt),
    )
    .slice(0, limit);
}
