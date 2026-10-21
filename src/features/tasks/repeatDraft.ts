import { nthWeekdayWords, ordinal } from '@/constants/tasks';
import type { ISODateString, RecurrenceRule } from '@/types';
import { isMonthDay, ruleOf } from '@/utils';

/**
 * The form's repeat, as it's being chosen (migration 0067): a preset chip, or
 * the builder — every N days / weeks / months / years, on which days, counted
 * from the schedule or from when it's done, and when it ends. Pure, so the
 * form only renders it.
 */

export type RepeatKind = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly' | 'custom';
/** Where in the month: its date, its nth weekday, the last such weekday, the
 *  last day. */
export type MonthOn = 'date' | 'nth' | 'lastWeekday' | 'lastDay';
export type RepeatEnds = 'never' | 'until' | 'count';

export interface RepeatDraft {
  kind: RepeatKind;
  freq: RecurrenceRule['freq'];
  every: number;
  weekdays: number[];
  monthOn: MonthOn;
  /** The rule's own day of the month, kept while the due date is that day
   *  clamped — the 31st stays the 31st when it's due on the 28th. */
  monthDay?: number;
  fromDone: boolean;
  ends: RepeatEnds;
  until?: ISODateString;
  count: number;
}

const BASE: Omit<RepeatDraft, 'kind'> = {
  freq: 'week',
  every: 1,
  weekdays: [],
  monthOn: 'date',
  fromDone: false,
  ends: 'never',
  count: 10,
};

const dayOf = (date: ISODateString) => new Date(`${date}T00:00:00`);

/** The draft a preset chip stands for, on `due`. */
export function presetDraft(kind: RepeatKind, due: ISODateString): RepeatDraft {
  const weekday = dayOf(due).getDay();
  switch (kind) {
    case 'daily':
      return { ...BASE, kind, freq: 'day' };
    case 'weekdays':
      return { ...BASE, kind, freq: 'week', weekdays: [1, 2, 3, 4, 5] };
    case 'weekly':
      return { ...BASE, kind, freq: 'week', weekdays: [weekday] };
    case 'monthly':
      return { ...BASE, kind, freq: 'month' };
    case 'yearly':
      return { ...BASE, kind, freq: 'year' };
    case 'custom':
      return { ...BASE, kind, freq: 'week', weekdays: [weekday] };
    default:
      return { ...BASE, kind: 'none' };
  }
}

/** The draft a task opens with: its rule (its own, or its preset's). */
export function draftFromTask(
  task: Parameters<typeof ruleOf>[0] | null | undefined,
  due: ISODateString,
): RepeatDraft {
  if (!task || task.recurrence === 'none') return presetDraft('none', due);
  const rule = ruleOf(task);
  if (!rule) return presetDraft('custom', due);
  const start = dayOf(rule.start);
  const draft: RepeatDraft = {
    ...BASE,
    kind: 'custom',
    freq: rule.freq,
    every: Math.max(1, rule.every),
    weekdays: rule.weekdays?.length ? [...rule.weekdays] : [start.getDay()],
    monthOn:
      rule.nth !== undefined
        ? rule.nth < 0
          ? 'lastWeekday'
          : 'nth'
        : (rule.monthDay ?? 0) < 0
          ? 'lastDay'
          : 'date',
    ...(rule.monthDay !== undefined && rule.monthDay > 0 && { monthDay: rule.monthDay }),
    fromDone: !!rule.fromDone,
    ends: rule.until ? 'until' : rule.count ? 'count' : 'never',
    ...(rule.until && { until: rule.until }),
    count: rule.count ?? BASE.count,
  };
  // Shown on its preset chip when it is exactly one.
  for (const kind of ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'] as const) {
    if (sameDraft({ ...presetDraft(kind, rule.start), kind: 'custom' }, draft)) {
      return { ...draft, kind };
    }
  }
  return draft;
}

function sameDraft(a: RepeatDraft, b: RepeatDraft): boolean {
  const key = (d: RepeatDraft) =>
    JSON.stringify([
      d.freq,
      d.every,
      d.freq === 'week' ? [...d.weekdays].sort() : [],
      d.freq === 'month' || d.freq === 'year' ? d.monthOn : '',
      d.fromDone,
      d.ends,
    ]);
  return key(a) === key(b);
}

/** The rule a draft makes, started on `due`; undefined for no repeat. */
export function ruleFromDraft(draft: RepeatDraft, due: ISODateString): RecurrenceRule | undefined {
  if (draft.kind === 'none') return undefined;
  const d = dayOf(due);
  const rule: RecurrenceRule = { freq: draft.freq, every: Math.max(1, draft.every), start: due };
  if (draft.fromDone) rule.fromDone = true;
  else if (draft.freq === 'week' && draft.weekdays.length > 0) {
    rule.weekdays = [...draft.weekdays].sort();
  } else if (draft.freq === 'month' || draft.freq === 'year') {
    if (draft.monthOn === 'lastDay') rule.monthDay = -1;
    else if (draft.monthOn === 'date' && draft.monthDay && isMonthDay(due, draft.monthDay)) {
      rule.monthDay = draft.monthDay;
    } else if (draft.monthOn === 'nth' || draft.monthOn === 'lastWeekday') {
      rule.nth = draft.monthOn === 'lastWeekday' ? -1 : Math.min(4, Math.ceil(d.getDate() / 7));
      rule.weekday = d.getDay();
    }
  }
  if (draft.ends === 'until' && draft.until) rule.until = draft.until;
  if (draft.ends === 'count' && draft.count > 0) rule.count = draft.count;
  return rule;
}

/** Where in the month a month or year repeat can fall, read off `due`: its
 *  date, its weekday's place, the last such weekday when it is one, the last
 *  day. */
export function monthOnOptions(due: ISODateString): { id: MonthOn; label: string }[] {
  const d = dayOf(due);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const nth = Math.ceil(d.getDate() / 7);
  const options: { id: MonthOn; label: string }[] = [
    { id: 'date', label: `The ${ordinal(d.getDate())}` },
  ];
  // A 5th weekday isn't in every month: it's the last one.
  if (nth <= 4) options.push({ id: 'nth', label: capital(nthWeekdayWords(nth, d.getDay())) });
  if (d.getDate() + 7 > last) {
    options.push({ id: 'lastWeekday', label: capital(nthWeekdayWords(-1, d.getDay())) });
  }
  options.push({ id: 'lastDay', label: 'The last day' });
  return options;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
