import { TASK_CATEGORIES } from '@/constants/tasks';
import type { TaskPriority, TaskRecurrence } from '@/types';

import { addDays, todayISO, toISODate } from './date';
import { normalizeTags } from './tags';

/**
 * Natural-language quick-add. Turns a single line like
 *   "email Sam tomorrow 9am #work !high"
 * into a structured draft: title "email Sam", due tomorrow at 09:00, category
 * work, high priority.
 *
 * Design rules:
 *   - Conservative. A token is only consumed when it's unambiguous — bare
 *     numbers stay in the title ("buy 5 apples" keeps the 5), times need am/pm
 *     or a colon, categories must match a real category.
 *   - Pure and dependency-light so it's trivial to unit-test. Dates resolve
 *     against the local day (via the same helpers the rest of the app uses).
 *   - Order matters: priority/category first, then recurrence, then time, then
 *     date — each strips its match so later matchers see a cleaner string.
 */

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
  /** Rough time estimate in minutes, from tokens like "30m", "1h", "1h 30m". */
  estimateMinutes?: number;
}

interface CategoryLike {
  id: string;
  label: string;
}

/** JS weekday number, 0 = Sunday. */
const WEEKDAY: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const MONTH: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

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

export function parseQuickTask(
  input: string,
  categories: CategoryLike[] = TASK_CATEGORIES,
): ParsedQuickTask {
  const result: ParsedQuickTask = { title: '' };
  let s = ` ${input} `;

  // ── Priority ───────────────────────────────────────────────────────────────
  s = s.replace(/\sp([1-4])\b/i, (_m, n: string) => {
    result.priority = (['high', 'medium', 'low', 'none'] as TaskPriority[])[Number(n) - 1];
    return ' ';
  });
  if (!result.priority) {
    s = s.replace(/\s!(high|urgent|medium|med|mid|low)\b/i, (_m, w: string) => {
      const l = w.toLowerCase();
      result.priority =
        l === 'urgent' ? 'high' : l === 'med' || l === 'mid' ? 'medium' : (l as TaskPriority);
      return ' ';
    });
  }

  // ── Category & tags (#token) ────────────────────────────────────────────────
  // The first #token that matches a known category becomes the category; every
  // other #token becomes a free-form tag. All are stripped from the title.
  const tags: string[] = [];
  s = s.replace(/\s#([a-z0-9_-]+)/gi, (_m, token: string) => {
    const found = categories.find(
      (c) =>
        c.id.toLowerCase() === token.toLowerCase() || c.label.toLowerCase() === token.toLowerCase(),
    );
    if (found && !result.category) {
      result.category = found.id;
    } else {
      tags.push(token);
    }
    return ' ';
  });
  if (tags.length > 0) result.tags = normalizeTags(tags);

  // ── Recurrence ───────────────────────────────────────────────────────────────
  // Cadences require an explicit "every …" (or bare "weekdays") so common noun
  // phrases like "weekly report", "monthly fee" or "quarterly review" stay as
  // titles instead of silently becoming repeating tasks. Specific multi-word
  // rules come before the generic ones they contain ("every 2 weeks" before
  // "every week").
  const recurrenceRules: { re: RegExp; recurrence: TaskRecurrence }[] = [
    { re: /\severy\s?day\b/i, recurrence: 'daily' },
    { re: /\s(?:weekdays|every\s+weekday)\b/i, recurrence: 'weekdays' },
    { re: /\severy\s+(?:2|two)\s+weeks\b/i, recurrence: 'biweekly' },
    { re: /\severy\s+quarter\b/i, recurrence: 'quarterly' },
    { re: /\severy\s+month\b/i, recurrence: 'monthly' },
    { re: /\severy\s+year\b/i, recurrence: 'yearly' },
    { re: /\severy\s+week\b/i, recurrence: 'weekly' },
  ];
  for (const rule of recurrenceRules) {
    if (rule.re.test(s)) {
      s = s.replace(rule.re, ' ');
      result.recurrence = rule.recurrence;
      break;
    }
  }
  let recurrenceWeekday: number | undefined;
  if (!result.recurrence) {
    s = s.replace(/\severy\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i, (_m, wd: string) => {
      recurrenceWeekday = WEEKDAY[wd.toLowerCase()];
      result.recurrence = 'custom';
      result.recurrenceDays = [recurrenceWeekday!];
      return ' ';
    });
  }

  // ── Estimate (30m / 1h / 1h 30m) ────────────────────────────────────────────
  // Parsed before time so "1h" isn't confused with a clock value. Hours and
  // minutes are matched independently and summed.
  let estimate = 0;
  s = s.replace(/\b(\d+)\s?(h|hr|hrs|hour|hours)\b/i, (_m, n: string) => {
    estimate += Number(n) * 60;
    return ' ';
  });
  s = s.replace(/\b(\d+)\s?(m|min|mins|minute|minutes)\b/i, (_m, n: string) => {
    estimate += Number(n);
    return ' ';
  });
  if (estimate > 0) result.estimateMinutes = estimate;

  // ── Time ─────────────────────────────────────────────────────────────────────
  const setTime = (h: number, m: number) => {
    if (h >= 0 && h < 24 && m >= 0 && m < 60) result.dueTime = `${pad(h)}:${pad(m)}`;
  };
  if (/\bnoon\b/i.test(s)) {
    s = s.replace(/\s?\bnoon\b/i, ' ');
    setTime(12, 0);
  } else if (/\bmidnight\b/i.test(s)) {
    s = s.replace(/\s?\bmidnight\b/i, ' ');
    setTime(0, 0);
  } else {
    // 5:30pm / at 5:30 pm / 17:30 / 5:30
    let matched = s.replace(
      /\s(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?\b/i,
      (m, h: string, mm: string, ap?: string) => {
        let hour = Number(h);
        if (ap) {
          const pm = ap.toLowerCase() === 'pm';
          hour = (hour % 12) + (pm ? 12 : 0);
        }
        setTime(hour, Number(mm));
        return result.dueTime ? ' ' : m;
      },
    );
    if (matched === s) {
      // 6pm / at 6 pm (no minutes) — only with am/pm, to avoid eating bare numbers
      matched = s.replace(/\s(?:at\s+)?(\d{1,2})\s*(am|pm)\b/i, (m, h: string, ap: string) => {
        const hour = (Number(h) % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0);
        setTime(hour, 0);
        return result.dueTime ? ' ' : m;
      });
    }
    s = matched;
  }

  // ── Date ─────────────────────────────────────────────────────────────────────
  const setDate = (d: string) => {
    if (!result.dueDate) result.dueDate = d;
  };
  const dateRules: { re: RegExp; resolve: (m: RegExpMatchArray) => string }[] = [
    { re: /\sday\s+after\s+tomorrow\b/i, resolve: () => addDays(todayISO(), 2) },
    { re: /\s(tomorrow|tmrw|tmr)\b/i, resolve: () => addDays(todayISO(), 1) },
    { re: /\s(today|tonight)\b/i, resolve: () => todayISO() },
    { re: /\snext\s+week\b/i, resolve: () => addDays(todayISO(), 7) },
    { re: /\snext\s+month\b/i, resolve: () => addMonthsClamped(todayISO(), 1) },
    { re: /\sin\s+(\d+)\s+days?\b/i, resolve: (m) => addDays(todayISO(), Number(m[1])) },
    { re: /\sin\s+(\d+)\s+weeks?\b/i, resolve: (m) => addDays(todayISO(), Number(m[1]) * 7) },
    { re: /\sin\s+(\d+)\s+months?\b/i, resolve: (m) => addMonthsClamped(todayISO(), Number(m[1])) },
    {
      // "aug 3", "august 3rd"
      re: /\s(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i,
      resolve: (m) => monthDayDate(MONTH[m[1]!.toLowerCase()]!, Number(m[2])),
    },
    {
      // "3 aug", "3rd august"
      re: /\s(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i,
      resolve: (m) => monthDayDate(MONTH[m[2]!.toLowerCase()]!, Number(m[1])),
    },
    {
      re: /\s(?:next\s+|this\s+)?(sun|mon|tue|wed|thu|fri|sat)(?:day|nes|urs|s)?[a-z]*\b/i,
      resolve: (m) => nextWeekday(WEEKDAY[m[1]!.toLowerCase()]!),
    },
  ];
  for (const rule of dateRules) {
    const m = s.match(rule.re);
    if (m) {
      setDate(rule.resolve(m));
      s = s.replace(rule.re, ' ');
      break;
    }
  }

  // A "every <weekday>" recurrence with no explicit date starts on that weekday.
  if (result.recurrence === 'custom' && recurrenceWeekday !== undefined && !result.dueDate) {
    result.dueDate = nextWeekday(recurrenceWeekday);
  }

  // ── Day part (morning / afternoon / evening) ────────────────────────────────
  // A loose time slot rather than an exact clock time. A qualified phrase
  // ("in the morning", "this afternoon", "tomorrow evening") is always taken;
  // a bare "morning" is only consumed once a date is known ("fri evening"), so
  // title nouns like "buy a morning paper" keep their word.
  if (!result.dueTime) {
    const qualifiedRe = /\s(in\s+the|this|today|tomorrow)\s+(morning|afternoon|evening)\b/i;
    const qualified = s.match(qualifiedRe);
    if (qualified) {
      const prefix = qualified[1]!.toLowerCase();
      const token = qualified[2]!.toLowerCase();
      result.dueTime = token;
      s = s.replace(qualifiedRe, ' ');
      if (!result.dueDate && (prefix === 'this' || prefix === 'today' || prefix === 'tomorrow')) {
        result.dueDate = prefix === 'tomorrow' ? addDays(todayISO(), 1) : todayISO();
      }
    } else if (result.dueDate) {
      const bare = s.match(/\s(morning|afternoon|evening)\b/i);
      if (bare) {
        result.dueTime = bare[1]!.toLowerCase();
        s = s.replace(/\s(morning|afternoon|evening)\b/i, ' ');
      }
    }
  }

  result.title = s.replace(/\s+/g, ' ').trim();
  // If parsing consumed the whole line, keep the original as the title rather
  // than creating a nameless task.
  if (!result.title) {
    result.title = input.trim();
  }
  return result;
}
