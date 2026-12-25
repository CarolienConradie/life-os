import { TASK_CATEGORIES } from '@/constants/tasks';
import type { RecurrenceRule, TaskPriority, TaskRecurrence } from '@/types';

import { addDays, todayISO, toISODate } from './date';
import { firstRuleDate, presetFor } from './schedule';
import { normalizeTags } from './tags';

/**
 * Natural-language quick-add. Turns a single line like
 *   "email Sam tomorrow 9am #work !high"
 * into a structured draft: title "email Sam", due tomorrow at 09:00, category
 * work, high priority.
 *
 * Design rules:
 *   - Conservative. A token is only consumed when it's unambiguous: bare
 *     numbers stay in the title ("buy 5 apples" keeps the 5), times need am/pm
 *     or a colon, categories must match a real category, and a day or a month
 *     is a whole word from a closed list. That last one was a prefix: "monthly"
 *     read as Monday, "friend" and "fridge" as Friday, "wedding" as Wednesday,
 *     and the words left the title with the date they were mistaken for.
 *   - Pure and dependency-light so it's trivial to unit-test. Dates resolve
 *     against the local day (via the same helpers the rest of the app uses).
 *   - Order matters: priority/category first, then recurrence, then time, then
 *     date: each strips its match so later matchers see a cleaner string.
 *   - Every reading says what it consumed (`matched`), and any reading can be
 *     turned off (`ignore`): a capture's chips undo one reading at a time, and
 *     the words go back into the title.
 */

/** A reading the parser can make: one chip in a capture's preview. */
export type QuickField =
  'priority' | 'category' | 'tags' | 'recurrence' | 'estimate' | 'time' | 'date';

export interface ParsedQuickTask {
  title: string;
  dueDate?: string;
  dueTime?: string;
  /** A category id (built-in or custom) when a `#tag` matched one. */
  category?: string;
  /** Free-form labels from `#tags` that didn't match a category. */
  tags?: string[];
  priority?: TaskPriority;
  recurrence?: TaskRecurrence;
  recurrenceDays?: number[];
  /** A repeat only a rule can say (0067): "every 3 days", "2nd Tuesday",
   *  "last day of the month", "every! 2 weeks". `recurrence` is its nearest
   *  preset. */
  recurrenceRule?: RecurrenceRule;
  /** Rough time estimate in minutes, from tokens like "30m", "1h", "1h 30m". */
  estimateMinutes?: number;
  /** The words each reading consumed, as typed. */
  matched: Partial<Record<QuickField, string>>;
}

interface CategoryLike {
  id: string;
  label: string;
}

/** JS weekday number (0 = Sunday) for every way a day is written. */
const WEEKDAY: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

/** JS month number (0 = January) for every way a month is written. */
const MONTH: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

/** Alternation of whole words, longest first so "thurs" wins over "thu". */
const words = (table: Record<string, number>) =>
  Object.keys(table)
    .sort((a, b) => b.length - a.length)
    .join('|');
const WD = words(WEEKDAY);
/** Without a lead-in ("on", "by", "next", "this") "sat" and "sun" are words
 *  first ("sat down with Sam", "sun cream") so only they need one. */
const WD_BARE = words(
  Object.fromEntries(Object.entries(WEEKDAY).filter(([w]) => w !== 'sat' && w !== 'sun')),
);
const MO = words(MONTH);
/** Where a day or an hour ends: not in "Friday's paper", "mon-fri" or
 *  "9am-10am", where the word is part of a longer one. Taking it out of those
 *  left "'s paper" for a title. */
const END = "\\b(?!['’/–-])";

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Next date (1–7 days ahead) landing on `target` weekday. Today's weekday
 *  resolves to a week out, so "monday" typed on Monday means next Monday. */
function nextWeekday(target: number): string {
  const dow = new Date(`${todayISO()}T00:00:00`).getDay();
  const delta = (target - dow + 7) % 7 || 7;
  return addDays(todayISO(), delta);
}

function addMonthsClamped(fromISO: string, months: number): string {
  const d = new Date(`${fromISO}T00:00:00`);
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return toISODate(target);
}

/** Month/day (this year, or next year if the date has already passed). */
function monthDayDate(month: number, day: number): string {
  const year = new Date(`${todayISO()}T00:00:00`).getFullYear();
  const thisYear = toISODate(new Date(year, month, day));
  return thisYear < todayISO() ? toISODate(new Date(year + 1, month, day)) : thisYear;
}

/** "1st"…"4th", "first"…"fourth", "last" (-1). */
const NTH_OF: Record<string, number> = {
  '1st': 1,
  first: 1,
  '2nd': 2,
  second: 2,
  '3rd': 3,
  third: 3,
  '4th': 4,
  fourth: 4,
  last: -1,
};
const NTH = Object.keys(NTH_OF).join('|');
const unitOf = (word: string) => word.toLowerCase().replace(/s$/, '') as RecurrenceRule['freq'];
/** "3" → 3, "other" → 2, absent → 1. */
const stepOf = (word?: string) =>
  !word ? 1 : word.toLowerCase() === 'other' ? 2 : Math.max(1, Number(word));

const weekdayOf = (word: string) =>
  WEEKDAY[word.toLowerCase().replace(/s$/, '')] ?? WEEKDAY[word.toLowerCase()];

/** The commas and dashes that stood around words now taken out: "Dentist,
 *  tomorrow, 9am" is "Dentist". */
const tidy = (title: string) =>
  title
    .replace(/\s+([,;])/g, '$1')
    .replace(/([,;])(?:\s*[,;])+/g, '$1')
    .replace(/^[\s,;]+|(?:[\s,;]|\s[–-])+$/g, '');

export function parseQuickTask(
  input: string,
  categories: CategoryLike[] = TASK_CATEGORIES,
  ignore: ReadonlySet<QuickField> = new Set(),
): ParsedQuickTask {
  const result: ParsedQuickTask = { title: '', matched: {} };
  const matched = result.matched;
  let s = ` ${input} `;
  const note = (field: QuickField, text: string) => {
    const t = text.trim();
    matched[field] = matched[field] ? `${matched[field]} ${t}` : t;
  };

  // Priority
  if (!ignore.has('priority')) {
    s = s.replace(/\sp([1-4])\b/i, (m, n: string) => {
      result.priority = (['high', 'medium', 'low', 'none'] as TaskPriority[])[Number(n) - 1];
      note('priority', m);
      return ' ';
    });
    if (!result.priority) {
      s = s.replace(/\s!(high|urgent|medium|med|mid|low)\b/i, (m, w: string) => {
        const l = w.toLowerCase();
        result.priority =
          l === 'urgent' ? 'high' : l === 'med' || l === 'mid' ? 'medium' : (l as TaskPriority);
        note('priority', m);
        return ' ';
      });
    }
  }

  // Category & tags (#token)
  // The first #token that matches a known category becomes the category; every
  // other #token becomes a free-form tag. All are stripped from the title,
  // unless that reading is turned off, when the token stays as typed.
  const tags: string[] = [];
  s = s.replace(/\s#([a-z0-9_-]+)/gi, (m, token: string) => {
    const found = categories.find(
      (c) =>
        c.id.toLowerCase() === token.toLowerCase() || c.label.toLowerCase() === token.toLowerCase(),
    );
    if (found && !result.category && !ignore.has('category')) {
      result.category = found.id;
      note('category', m);
      return ' ';
    }
    if (found && !result.category) return m;
    if (ignore.has('tags')) return m;
    tags.push(token);
    note('tags', m);
    return ' ';
  });
  if (tags.length > 0) result.tags = normalizeTags(tags);

  // Recurrence
  // Cadences require an explicit "every …" (or bare "weekdays") so common noun
  // phrases like "weekly report", "monthly fee" or "quarterly review" stay as
  // titles instead of silently becoming repeating tasks. Specific multi-word
  // rules come before the generic ones they contain ("every 2 weeks" before
  // "every week").
  let recurrenceWeekday: number | undefined;
  // A repeat only a rule can say (0067), started on its first day below.
  let ruleDraft: Omit<RecurrenceRule, 'start'> | undefined;
  if (!ignore.has('recurrence')) {
    const UNIT = '(day|week|month|year)s?';
    const ruleReaders: { re: RegExp; read: (m: RegExpMatchArray) => typeof ruleDraft }[] = [
      // "every! 2 weeks", "every! month": counted from when it's done.
      {
        re: new RegExp(`\\severy!\\s*(?:(\\d+|other)\\s+)?${UNIT}\\b`, 'i'),
        read: (m) => ({ freq: unitOf(m[2]!), every: stepOf(m[1]), fromDone: true }),
      },
      // "last day of the month"
      {
        re: /\s(?:every\s+|on\s+)?(?:the\s+)?last\s+day\s+of\s+(?:the|every|each)\s+month\b/i,
        read: () => ({ freq: 'month', every: 1, monthDay: -1 }),
      },
      // "2nd tuesday", "every 2nd tue", "the last friday of the month"
      {
        re: new RegExp(
          `\\s(?:every\\s+|on\\s+)?(?:the\\s+)?(${NTH})\\s+(${WD})\\b(?:\\s+of\\s+(?:the|every|each)\\s+month\\b)?`,
          'i',
        ),
        read: (m) => {
          const nth = NTH_OF[m[1]!.toLowerCase()]!;
          // A bare "last friday" reads as a day gone by: only "every last
          // friday" or "… of the month" is a repeat.
          if (nth < 0 && !/every|month/i.test(m[0])) return undefined;
          return { freq: 'month', every: 1, nth, weekday: weekdayOf(m[2]!)! };
        },
      },
      // "every 3 days", "every other day", "every 6 weeks", "every 2 months",
      // what a preset already says ("every 2 weeks", "every other week") stays
      // one.
      {
        re: new RegExp(`\\severy\\s+(\\d+|other)\\s+${UNIT}\\b`, 'i'),
        read: (m) => {
          const every = stepOf(m[1]);
          const freq = unitOf(m[2]!);
          if (every === 1 || (freq === 'week' && every === 2)) return undefined;
          return { freq, every };
        },
      },
    ];
    for (const reader of ruleReaders) {
      const m = s.match(reader.re);
      const draft = m && reader.read(m);
      if (m && draft) {
        ruleDraft = draft;
        note('recurrence', m[0]);
        s = s.replace(reader.re, ' ');
        break;
      }
    }
    const rules: { re: RegExp; recurrence: TaskRecurrence }[] = [
      { re: /\severy\s?day\b/i, recurrence: 'daily' },
      { re: /\s(?:weekdays|every\s+weekday)\b/i, recurrence: 'weekdays' },
      { re: /\severy\s+(?:2|two)\s+weeks\b/i, recurrence: 'biweekly' },
      { re: /\severy\s+other\s+week\b/i, recurrence: 'biweekly' },
      { re: /\severy\s+quarter\b/i, recurrence: 'quarterly' },
      { re: /\severy\s+month\b/i, recurrence: 'monthly' },
      { re: /\severy\s+year\b/i, recurrence: 'yearly' },
      { re: /\severy\s+week\b/i, recurrence: 'weekly' },
    ];
    for (const rule of ruleDraft ? [] : rules) {
      const m = s.match(rule.re);
      if (m) {
        s = s.replace(rule.re, ' ');
        result.recurrence = rule.recurrence;
        note('recurrence', m[0]);
        break;
      }
    }
    if (!result.recurrence && !ruleDraft) {
      // "every other tue": every two weeks, on that day.
      const other = new RegExp(`\\severy\\s+other\\s+(${WD})s?\\b`, 'i');
      const om = s.match(other);
      if (om) {
        recurrenceWeekday = weekdayOf(om[1]!);
        result.recurrence = 'biweekly';
        note('recurrence', om[0]);
        s = s.replace(other, ' ');
      }
    }
    if (!result.recurrence && !ruleDraft) {
      // "every monday", "every mon, wed and fri"
      const list = new RegExp(
        `\\severy\\s+((?:${WD})s?\\b(?:\\s*(?:,|and|&)\\s*(?:${WD})s?\\b)*)`,
        'i',
      );
      const lm = s.match(list);
      if (lm) {
        const days = [
          ...new Set(
            lm[1]!
              .split(/\s*(?:,|and|&)\s*/i)
              .map((w) => weekdayOf(w.trim()))
              .filter((d): d is number => d !== undefined),
          ),
        ];
        if (days.length > 0) {
          result.recurrence = 'custom';
          result.recurrenceDays = days.sort((a, b) => a - b);
          // It starts on the soonest of its days.
          recurrenceWeekday = days.reduce((best, d) =>
            nextWeekday(d) < nextWeekday(best) ? d : best,
          );
          note('recurrence', lm[0]);
          s = s.replace(list, ' ');
        }
      }
    }
  }

  // Estimate (30m / 1h / 1h 30m)
  // Parsed before time so "1h" isn't confused with a clock value. Hours and
  // minutes are matched independently and summed.
  if (!ignore.has('estimate')) {
    let estimate = 0;
    s = s.replace(/\b(\d+)\s?(h|hr|hrs|hour|hours)\b/i, (m, n: string) => {
      estimate += Number(n) * 60;
      note('estimate', m);
      return ' ';
    });
    s = s.replace(/\b(\d+)\s?(m|min|mins|minute|minutes)\b/i, (m, n: string) => {
      estimate += Number(n);
      note('estimate', m);
      return ' ';
    });
    if (estimate > 0) result.estimateMinutes = estimate;
  }

  // Time
  const setTime = (h: number, m: number) => {
    if (h >= 0 && h < 24 && m >= 0 && m < 60) result.dueTime = `${pad(h)}:${pad(m)}`;
  };
  if (!ignore.has('time')) {
    const keyword = s.match(/\s?\b(noon|midnight)\b/i);
    if (keyword) {
      s = s.replace(keyword[0], ' ');
      if (keyword[1]!.toLowerCase() === 'noon') setTime(12, 0);
      else setTime(0, 0);
      note('time', keyword[0]);
    } else {
      // 5:30pm / at 5:30 pm / 17:30 / 5:30
      let matched = s.replace(
        new RegExp(`\\s(?:at\\s+)?(\\d{1,2}):(\\d{2})\\s*(am|pm)?${END}`, 'i'),
        (m, h: string, mm: string, ap?: string) => {
          let hour = Number(h);
          if (ap) {
            const pm = ap.toLowerCase() === 'pm';
            hour = (hour % 12) + (pm ? 12 : 0);
          }
          setTime(hour, Number(mm));
          if (!result.dueTime) return m;
          note('time', m);
          return ' ';
        },
      );
      if (matched === s) {
        // 6pm / at 6 pm (no minutes), only with am/pm, to avoid eating bare numbers
        matched = s.replace(
          new RegExp(`\\s(?:at\\s+)?(\\d{1,2})\\s*(am|pm)${END}`, 'i'),
          (m, h: string, ap: string) => {
            const hour = (Number(h) % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0);
            setTime(hour, 0);
            if (!result.dueTime) return m;
            note('time', m);
            return ' ';
          },
        );
      }
      s = matched;
    }
  }

  // Date
  // "on" or "by" before a date is part of it: "bins on Thursday" is "bins".
  let tonight = false;
  if (!ignore.has('date')) {
    const lead = '(?:on\\s+|by\\s+)?';
    const dateRules: { re: RegExp; resolve: (m: RegExpMatchArray) => string }[] = [
      { re: /\sday\s+after\s+tomorrow\b/i, resolve: () => addDays(todayISO(), 2) },
      {
        re: new RegExp(`\\s${lead}(tomorrow|tmrw|tmr)${END}`, 'i'),
        resolve: () => addDays(todayISO(), 1),
      },
      {
        re: new RegExp(`\\s${lead}(today|tonight)${END}`, 'i'),
        resolve: (m) => {
          tonight = m[1]!.toLowerCase() === 'tonight';
          return todayISO();
        },
      },
      { re: new RegExp(`\\snext\\s+week${END}`, 'i'), resolve: () => addDays(todayISO(), 7) },
      {
        re: new RegExp(`\\snext\\s+month${END}`, 'i'),
        resolve: () => addMonthsClamped(todayISO(), 1),
      },
      { re: /\sin\s+(\d+)\s+days?\b/i, resolve: (m) => addDays(todayISO(), Number(m[1])) },
      {
        re: /\sin\s+(\d+)\s+weeks?\b/i,
        resolve: (m) => addDays(todayISO(), Number(m[1]) * 7),
      },
      {
        re: /\sin\s+(\d+)\s+months?\b/i,
        resolve: (m) => addMonthsClamped(todayISO(), Number(m[1])),
      },
      {
        // "aug 3", "on august 3rd"
        re: new RegExp(`\\s${lead}(${MO})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'),
        resolve: (m) => monthDayDate(MONTH[m[1]!.toLowerCase()]!, Number(m[2])),
      },
      {
        // "3 aug", "by 3rd august"
        re: new RegExp(`\\s${lead}(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MO})\\b`, 'i'),
        resolve: (m) => monthDayDate(MONTH[m[2]!.toLowerCase()]!, Number(m[1])),
      },
      {
        // "next mon", "on this sat"
        re: new RegExp(`\\s${lead}(?:next|this)\\s+(${WD})${END}`, 'i'),
        resolve: (m) => nextWeekday(weekdayOf(m[1]!)!),
      },
      {
        // "on thurs", "by sun"
        re: new RegExp(`\\s(?:on|by)\\s+(${WD})${END}`, 'i'),
        resolve: (m) => nextWeekday(weekdayOf(m[1]!)!),
      },
      {
        // "friday", "wed"
        re: new RegExp(`\\s(${WD_BARE})${END}`, 'i'),
        resolve: (m) => nextWeekday(weekdayOf(m[1]!)!),
      },
    ];
    for (const rule of dateRules) {
      const m = s.match(rule.re);
      if (m) {
        if (!result.dueDate) result.dueDate = rule.resolve(m);
        note('date', m[0]);
        s = s.replace(rule.re, ' ');
        break;
      }
    }
  }

  // A repeat on a weekday with no explicit date starts on that weekday: part
  // of the repeat, not a date of its own.
  if (recurrenceWeekday !== undefined && !result.dueDate) {
    result.dueDate = nextWeekday(recurrenceWeekday);
  }

  // A rule starts on the date given, or today, and is due on its first day
  // from there: "2nd tuesday" typed on the 20th is due on next month's.
  if (ruleDraft) {
    const from: RecurrenceRule = { ...ruleDraft, start: result.dueDate ?? todayISO() };
    // Anchored on its first day, so "every 2 months" counts from that one.
    const rule = { ...from, start: firstRuleDate(from) ?? from.start };
    const preset = presetFor(rule);
    result.recurrenceRule = rule;
    result.recurrence = preset.recurrence;
    if (preset.recurrenceDays) result.recurrenceDays = preset.recurrenceDays;
    result.dueDate = rule.start;
  }

  // Day part (morning / afternoon / evening)
  // A loose time slot rather than an exact clock time. "@evening" is always
  // taken, as is a qualified phrase ("in the morning", "this afternoon",
  // "tomorrow evening"); a bare "morning" is only consumed once a date is known
  // ("fri evening"), so title nouns like "buy a morning paper" keep their word.
  // "tonight" is this evening.
  if (!ignore.has('time') && !result.dueTime) {
    const at = s.match(/\s@(morning|afternoon|evening)\b/i);
    const qualifiedRe = /\s(in\s+the|this|today|tomorrow)\s+(morning|afternoon|evening)\b/i;
    const qualified = s.match(qualifiedRe);
    if (at) {
      result.dueTime = at[1]!.toLowerCase();
      note('time', at[0]);
      s = s.replace(at[0], ' ');
    } else if (qualified) {
      const prefix = qualified[1]!.toLowerCase();
      result.dueTime = qualified[2]!.toLowerCase();
      note('time', qualified[0]);
      s = s.replace(qualifiedRe, ' ');
      if (
        !result.dueDate &&
        !ignore.has('date') &&
        (prefix === 'this' || prefix === 'today' || prefix === 'tomorrow')
      ) {
        result.dueDate = prefix === 'tomorrow' ? addDays(todayISO(), 1) : todayISO();
      }
    } else if (result.dueDate) {
      const bare = s.match(/\s(morning|afternoon|evening)\b/i);
      if (bare) {
        result.dueTime = bare[1]!.toLowerCase();
        note('time', bare[0]);
        s = s.replace(/\s(morning|afternoon|evening)\b/i, ' ');
      } else if (tonight) {
        result.dueTime = 'evening';
      }
    }
  }

  result.title = s.replace(/\s+/g, ' ').trim();
  if (Object.keys(matched).length > 0) result.title = tidy(result.title);
  // If parsing consumed the whole line, keep the original as the title rather
  // than creating a nameless task.
  if (!result.title) {
    result.title = input.trim();
  }
  return result;
}
