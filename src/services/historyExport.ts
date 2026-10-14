import { Platform } from 'react-native';
import { Share } from 'react-native';

import { describeMood } from '@/constants/mood';
import type {
  Habit,
  ISODateString,
  MoodCheckIn,
  MorningEntry,
  Reflection,
  Routine,
  Task,
} from '@/types';
import { todayISO } from '@/utils';
import { buildLogByDate } from '@/utils/taskHistory';

/** Raw slices the History screen already renders — exported as CSV for
 *  spreadsheet / data-analysis tooling. */
export interface HistoryExportData {
  checkIns: MoodCheckIn[];
  mornings: MorningEntry[];
  reflections: Reflection[];
  habits: Habit[];
  tasks: Task[];
  routines: Routine[];
}

const CSV_HEADERS = [
  'date',
  'artifact',
  'name',
  'status',
  'value',
  'category',
  'note',
  'created_at',
] as const;

interface CsvRow {
  date: ISODateString;
  artifact: string;
  name: string;
  status: string;
  value: string;
  category: string;
  note: string;
  createdAt: string;
}

/** Escape a single field per RFC 4180 (quote fields containing separators,
 *  double-up embedded quotes). */
function csvCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toRow(date: ISODateString, row: Omit<CsvRow, 'date'>): CsvRow {
  return { date, ...row };
}

/**
 * Build a tidy long-format CSV of the History data — one row per artifact
 * occurrence (mood check-in, morning, reflection, habit
 * completion/skip, task log, routine completion/skip). Rows are sorted
 * chronologically by day then creation time so the output analyses cleanly in
 * Excel / Google Sheets / pandas.
 */
export function buildHistoryCSV(data: HistoryExportData): string {
  const rows: CsvRow[] = [];

  for (const c of data.checkIns) {
    rows.push(
      toRow(c.date, {
        artifact: 'mood',
        name: `Feeling ${describeMood(c)}`,
        status: '',
        value: String(c.mood),
        category: (c.emotions ?? []).join('; '),
        note: c.note ?? '',
        createdAt: c.timestamp,
      }),
    );
  }

  for (const m of data.mornings) {
    const gratitude = (m.gratitudeList ?? []).filter(Boolean).join('; ');
    rows.push(
      toRow(m.date, {
        artifact: 'morning',
        name: 'Morning mindset',
        status: '',
        value: m.mood != null ? String(m.mood) : '',
        category: '',
        note: [gratitude, m.dailyIntention, m.morningNote].filter(Boolean).join(' | '),
        createdAt: m.createdAt,
      }),
    );
  }

  for (const r of data.reflections) {
    rows.push(
      toRow(r.date, {
        artifact: 'reflection',
        name: 'Evening reflection',
        status: '',
        value: r.mood != null ? String(r.mood) : '',
        category: '',
        note: [r.wentWell, r.challenged, r.learned, r.note].filter(Boolean).join(' | '),
        createdAt: r.createdAt,
      }),
    );
  }

  for (const habit of data.habits) {
    const byDate = new Map<ISODateString, number>();
    for (const d of habit.completedDates) byDate.set(d, (byDate.get(d) ?? 0) + 1);
    for (const [date, n] of byDate) {
      rows.push(
        toRow(date, {
          artifact: 'habit',
          name: habit.name,
          status: 'completed',
          value: n > 1 ? String(n) : '',
          category: habit.category,
          note: '',
          createdAt: '',
        }),
      );
    }
    for (const skip of habit.skips ?? []) {
      rows.push(
        toRow(skip.date, {
          artifact: 'habit',
          name: habit.name,
          status: skip.keepStreak ? 'excused' : 'missed',
          value: '',
          category: habit.category,
          note: skip.note ?? '',
          createdAt: skip.createdAt,
        }),
      );
    }
    // The person's own notes, in their own export (never the research one).
    for (const [date, text] of Object.entries(habit.notes ?? {})) {
      rows.push(
        toRow(date, {
          artifact: 'habit',
          name: habit.name,
          status: 'note',
          value: '',
          category: habit.category,
          note: text,
          createdAt: '',
        }),
      );
    }
    // A habit being broken: one row per day with slips, the count as its value.
    const slipsByDate = new Map<ISODateString, number>();
    for (const slip of habit.slipLog ?? []) {
      slipsByDate.set(slip.date, (slipsByDate.get(slip.date) ?? 0) + 1);
    }
    for (const [date, n] of slipsByDate) {
      rows.push(
        toRow(date, {
          artifact: 'habit',
          name: habit.name,
          status: n > (habit.allowance ?? 0) ? 'slipped' : 'within_allowance',
          value: String(n),
          category: habit.category,
          note: '',
          createdAt: '',
        }),
      );
    }
  }

  for (const [date, entries] of buildLogByDate(data.tasks)) {
    for (const { task, log } of entries) {
      rows.push(
        toRow(date, {
          artifact: 'task',
          name: task.title,
          status: log.status,
          value: '',
          category: task.category,
          note: log.note ?? '',
          createdAt: log.completedAt,
        }),
      );
    }
  }

  for (const routine of data.routines) {
    for (const date of routine.completedDates ?? []) {
      rows.push(
        toRow(date, {
          artifact: 'routine',
          name: routine.name,
          status: 'completed',
          value: '',
          category: '',
          note: '',
          createdAt: '',
        }),
      );
    }
    for (const date of routine.skippedDates ?? []) {
      rows.push(
        toRow(date, {
          artifact: 'routine',
          name: routine.name,
          status: 'skipped',
          value: '',
          category: '',
          note: '',
          createdAt: '',
        }),
      );
    }
    // A replacement is exported as its own status, with the substitute in the
    // value column. Rolling it into 'skipped' would lose what actually ran, and
    // that is the whole reason the swap is recorded.
    for (const swap of routine.swapLog ?? []) {
      rows.push(
        toRow(swap.date, {
          artifact: 'routine',
          name: routine.name,
          status: 'replaced',
          value: data.routines.find((r) => r.id === swap.withRoutineId)?.name ?? '',
          category: '',
          note: '',
          createdAt: '',
        }),
      );
    }
  }

  rows.sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1,
  );

  const lines = [CSV_HEADERS.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(
      [
        csvCell(row.date),
        csvCell(row.artifact),
        csvCell(row.name),
        csvCell(row.status),
        csvCell(row.value),
        csvCell(row.category),
        csvCell(row.note),
        csvCell(row.createdAt),
      ].join(','),
    );
  }
  return lines.join('\n');
}

const EXPORT_FILENAME = (date: ISODateString) => `lifeos-history-${date}.csv`;

/** Download the History CSV — a browser download on web, the native share sheet
 *  on iOS/Android. Returns false if nothing was exported (no rows). */
export async function exportHistoryCSV(data: HistoryExportData): Promise<boolean> {
  const csv = buildHistoryCSV(data);
  const body = csv.split('\n');
  if (body.length <= 1) return false;
  const filename = EXPORT_FILENAME(todayISO());
  if (Platform.OS === 'web') {
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  }
  try {
    await Share.share({ message: csv, title: 'LifeOS history export' });
    return true;
  } catch {
    return false;
  }
}
