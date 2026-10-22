// Timestamps as the person's own clock read them.
//
// The app decides which day a timestamp belongs to on the phone, in the
// phone's zone: `localDayOf` (src/utils/date.ts) reads a Date's local fields.
// An Edge Function runs in UTC and cannot be moved — the runtime refuses
// `Deno.env.set('TZ')` — so a habit ticked at 01:30 in Johannesburg would be
// filed under the day before. Before the app's rules run on the server, every
// instant is therefore rewritten as the wall-clock time it was in the
// person's zone, with no offset: a string JavaScript reads as local time. In
// a zone without daylight saving — the runtime's UTC — that local time is the
// person's, field for field.
//
// Dependency-free, like the rest of _shared, so Jest runs it too.

/** An ISO 8601 instant: a date, a time, and a zone designator. Dates
 *  ('2026-10-22') and clock times ('06:30') are not instants and pass through. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Whether `timeZone` is an IANA zone this runtime knows. */
export function isTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** `instant` as `timeZone`'s clock showed it: 'YYYY-MM-DDTHH:mm:ss.sss', no
 *  offset. */
export function wallClock(instant: Date, timeZone: string): string {
  const part: Record<string, string> = {};
  for (const p of formatterFor(timeZone).formatToParts(instant)) part[p.type] = p.value;
  const ms = String(instant.getUTCMilliseconds()).padStart(3, '0');
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}:${part.second}.${ms}`;
}

/** The calendar day it is in `timeZone` at `instant`. */
export function dayIn(instant: Date, timeZone: string): string {
  return wallClock(instant, timeZone).slice(0, 10);
}

/** `value` with every instant in it, however deep in a row's JSON, rewritten
 *  as `timeZone`'s wall clock. Everything else is left as it is. */
export function onWallClock<T>(value: T, timeZone: string): T {
  if (typeof value === 'string') {
    if (!INSTANT.test(value)) return value;
    const instant = new Date(value);
    return (Number.isNaN(instant.getTime()) ? value : wallClock(instant, timeZone)) as T;
  }
  if (Array.isArray(value)) return value.map((v) => onWallClock(v, timeZone)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, onWallClock(v, timeZone)]),
    ) as T;
  }
  return value;
}
