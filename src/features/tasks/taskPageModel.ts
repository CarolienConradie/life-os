import type Ionicons from '@expo/vector-icons/Ionicons';

import { SKIP_REASON_LABEL } from '@/constants/skipReasons';
import { repeatLabel } from '@/constants/tasks';
import type { ISODateString, Task, TaskLogEntry } from '@/types';
import {
  dayInWords,
  daysBetween,
  formatDate,
  formatDuration,
  formatTimeLabel,
  hasLiveReminder,
  isRecurring,
  localClock,
  localDayOf,
  midSentence,
  pastDay,
  pendingSnoozes,
  relativeDay,
  remindersOf,
  reminderWords,
  standingReminders,
} from '@/utils';

export interface AboutLine {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
}

/**
 * A task's facts, in words: when it was added, when it's due or next, its plan,
 * its repeat, reminder, estimate and tags, and when a one-off was done. Each
 * only when it has one.
 */
export function aboutLines(task: Task, today: ISODateString, now: Date = new Date()): AboutLine[] {
  const repeating = isRecurring(task.recurrence);
  const lines: AboutLine[] = [
    {
      icon: 'add-circle-outline',
      text: `Added ${midSentence(pastDay(localDayOf(task.createdAt)))}`,
    },
  ];
  if (task.dueDate && !(task.completed && !repeating)) {
    const when = dayInWords(task.dueDate);
    const time = task.dueTime ? ` · ${formatTimeLabel(task.dueTime)}` : '';
    const late = task.dueDate < today ? ` · ${relativeDay(task.dueDate)}` : '';
    lines.push({
      icon: 'calendar-outline',
      // A repeat's due date is its next occurrence once today's is settled.
      text: `${repeating && task.dueDate > today ? 'Next one' : 'Due'} ${when}${time}${late}`,
    });
  }
  if (task.plannedOn && !task.completed) {
    lines.push({
      icon: 'sunny-outline',
      text:
        task.plannedOn === today
          ? 'Planned for today'
          : task.plannedOn < today
            ? `Planned for ${dayInWords(task.plannedOn)} — not done yet`
            : `Planned for ${dayInWords(task.plannedOn)}`,
    });
  }
  if (task.someday) lines.push({ icon: 'file-tray-outline', text: 'In Someday' });
  if (repeating) {
    lines.push({
      icon: 'repeat',
      text: `Repeats: ${repeatLabel(task)}`,
    });
  }
  // Its reminders (0068), each in words, and a snooze still to come.
  if (hasLiveReminder(task)) {
    const words = standingReminders(remindersOf(task)).map((r) => {
      const w = reminderWords(r, task.dueTime);
      return w.charAt(0).toLowerCase() + w.slice(1);
    });
    lines.push({
      icon: 'notifications-outline',
      text: `${words.length === 1 ? 'Reminder' : 'Reminders'}: ${words.join(' · ')}`,
    });
  }
  for (const at of pendingSnoozes(remindersOf(task), now)) {
    const day = localDayOf(at);
    lines.push({
      icon: 'alarm-outline',
      text: `Reminding you again ${day === today ? 'today' : dayInWords(day)} at ${localClock(at)}`,
    });
  }
  if (task.estimateMinutes) {
    lines.push({
      icon: 'hourglass-outline',
      text: `About ${formatDuration(task.estimateMinutes)}`,
    });
  }
  if (task.tags?.length) {
    lines.push({ icon: 'pricetags-outline', text: task.tags.map((t) => `#${t}`).join(' ') });
  }
  if (!repeating && task.completed && task.completedAt) {
    lines.push({
      icon: 'checkmark-circle-outline',
      text: `Done ${midSentence(pastDay(localDayOf(task.completedAt)))}`,
    });
  }
  return lines;
}

/** How many past occurrences a repeating task's page lists. */
export const HISTORY_SHOWN = 12;

export interface OccurrenceLine {
  date: ISODateString;
  status: TaskLogEntry['status'];
  /** "Done", "Done 1 day late", "Skipped · No time · “Late night”", "Passed". */
  label: string;
}

export interface OccurrenceHistory {
  lines: OccurrenceLine[];
  /** "9 of 12 done · 2 skipped · 1 passed" — counts, never a score. */
  summary: string;
}

/**
 * A repeating task's recent occurrences, from the log it already keeps: what
 * happened to each, newest first, up to today. A tick on a later day says how
 * late, since the work was for the day it belonged to. Days decided ahead aren't
 * history yet and are left out.
 *
 * The page showed none of this: a repeating task's whole record sat in its log
 * with nowhere to read it but the calendar of every task at once.
 */
export function occurrenceHistory(task: Task, today: ISODateString): OccurrenceHistory {
  const lines = (task.completionLog ?? [])
    .filter((e) => e.date <= today)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, HISTORY_SHOWN)
    .map((e): OccurrenceLine => ({ date: e.date, status: e.status, label: lineLabel(e) }));
  const count = (s: TaskLogEntry['status']) => lines.filter((l) => l.status === s).length;
  const parts = [
    `${count('completed')} of ${lines.length} done`,
    count('skipped') > 0 ? `${count('skipped')} skipped` : null,
    count('missed') > 0 ? `${count('missed')} passed` : null,
  ].filter(Boolean);
  return { lines, summary: lines.length > 0 ? parts.join(' · ') : '' };
}

function lineLabel(e: TaskLogEntry): string {
  if (e.status === 'completed') {
    const late = e.completedAt ? daysBetween(e.date, localDayOf(e.completedAt)) : 0;
    return late > 0 ? `Done ${late} ${late === 1 ? 'day' : 'days'} late` : 'Done';
  }
  if (e.status === 'skipped') {
    const why = [e.reason && SKIP_REASON_LABEL[e.reason], e.note && `“${e.note}”`].filter(Boolean);
    return ['Skipped', ...why].join(' · ');
  }
  // Written by the roll-forward for a day nobody decided about.
  return 'Passed';
}

export interface TextPart {
  text: string;
  /** Set when this part is a link. http and https only. */
  url?: string;
}

/**
 * A note split into plain text and links, so a link in it can be opened. Only
 * http(s): a note is typed by you, but anything else that looks like a scheme
 * is not opened from here. A sentence's full stop or closing bracket isn't
 * part of the address.
 */
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const re = /https?:\/\/[^\s<>"]+/gi;
  let last = 0;
  for (const m of text.matchAll(re)) {
    let url = m[0];
    while (/[.,;:!?)\]]$/.test(url)) url = url.slice(0, -1);
    const start = m.index ?? 0;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: url, url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export interface MoveLine {
  /** "Due Oct 9 → Oct 16", "Plan Oct 19 → off". */
  text: string;
  /** When it was moved: "today", "3d ago", "Oct 8". */
  when: string;
}

/** A task's moves (0066), newest first, each from → to. */
export function moveLines(task: Task): MoveLine[] {
  return [...(task.moves ?? [])].reverse().map((m) => ({
    text: `${m.field === 'due' ? 'Due' : 'Plan'} ${formatDate(m.from)} → ${
      m.to ? formatDate(m.to) : m.field === 'due' ? 'no date' : 'off'
    }`,
    when: midSentence(pastDay(localDayOf(m.at))),
  }));
}
