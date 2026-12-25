import {
  firstRuleDate,
  type ParsedQuickTask,
  parseQuickTask,
  type QuickField,
  ruleOf,
  todayISO,
} from '@/utils';

import { draftFromTask, type RepeatDraft } from './repeatDraft';

/**
 * The day, time and repeat typed into the form's title: "dentist tomorrow 9am".
 * The same reader as quick find's, for those three only. A priority, a list, a
 * tag and a length stay as typed: each has a control in the form, and "swim
 * 30m" is a title more often than it is a setting.
 */

const READ = ['recurrence', 'time', 'date'] as const satisfies readonly QuickField[];
const LEFT_AS_TYPED: readonly QuickField[] = ['priority', 'category', 'tags', 'estimate'];

export interface TypedDay {
  /** The title with those words taken out. */
  title: string;
  due?: string;
  time?: string;
  repeat?: RepeatDraft;
  /** The words taken out, as `kept` holds them. */
  words: string[];
  parsed: ParsedQuickTask;
}

const fold = (words: string) => words.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * What `title` says about when, or null when it says nothing. `kept` holds
 * words that are part of the title after all, and are left in it. `due` is the
 * day the form has already, for a repeat that names none of its own.
 */
export function readTypedDay(
  title: string,
  kept: ReadonlySet<string>,
  due: string | undefined,
): TypedDay | null {
  const ignore = new Set(LEFT_AS_TYPED);
  let parsed = parseQuickTask(title, [], ignore);
  const refused = () => READ.filter((f) => kept.has(fold(parsed.matched[f] ?? '')));
  for (let fields = refused(); fields.length > 0; fields = refused()) {
    for (const field of fields) ignore.add(field);
    // "every Monday" kept whole: its Monday isn't a date either.
    if (fields.includes('recurrence')) ignore.add('date');
    parsed = parseQuickTask(title, [], ignore);
  }

  const words = READ.flatMap((f) => (parsed.matched[f] ? [fold(parsed.matched[f])] : []));
  // Nothing but a day is a title still being typed, or one called "Friday".
  if (words.length === 0 || parsed.title === title.trim()) return null;

  return {
    title: parsed.title,
    due: parsed.dueDate,
    time: parsed.dueTime,
    ...repeatOf(parsed, due),
    words,
    parsed,
  };
}

/** The repeat typed, and the day it starts: its own when it names one, else its
 *  first day from the one picked. */
function repeatOf(
  { recurrence, recurrenceDays, recurrenceRule, dueDate, matched }: ParsedQuickTask,
  picked: string | undefined,
): Pick<TypedDay, 'due' | 'repeat'> | undefined {
  if (!recurrence) return undefined;
  const repeat = { recurrence, recurrenceDays, recurrenceRule };
  let start = dueDate ?? picked ?? todayISO();
  if (!matched.date && picked && picked > todayISO()) {
    const rule = ruleOf({ ...repeat, dueDate: picked });
    start = (rule && firstRuleDate({ ...rule, start: picked })) ?? picked;
  }
  return { due: start, repeat: draftFromTask({ ...repeat, dueDate: start }, start) };
}

/** `kept`, with everything in `title` that would be read as a day. For a title
 *  that is already settled: "Monday review", added before, is not due Monday. */
export function keepAsTyped(title: string, kept: ReadonlySet<string>): ReadonlySet<string> {
  const all = new Set(kept);
  for (let read = readTypedDay(title, all, undefined); read;) {
    for (const words of read.words) all.add(words);
    read = readTypedDay(title, all, undefined);
  }
  return all;
}
