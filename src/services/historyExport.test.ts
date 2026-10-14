import type { MoodCheckIn } from '@/types';

import { buildHistoryCSV, type HistoryExportData } from './historyExport';

function makeData(overrides: Partial<HistoryExportData> = {}): HistoryExportData {
  return {
    checkIns: [],
    mornings: [],
    reflections: [],
    habits: [],
    tasks: [],
    routines: [],
    ...overrides,
  };
}

/** A minimal mood check-in — the CSV's free-text artifact, used to exercise
 *  quoting and ordering. */
function checkIn(overrides: Partial<MoodCheckIn> = {}): MoodCheckIn {
  return {
    id: 'm1',
    userId: 'u1',
    timestamp: '2026-08-01T08:00:00.000Z',
    date: '2026-08-01',
    mood: 3,
    moodScale: 5,
    emotions: [],
    energy: 5,
    stress: 5,
    ...overrides,
  };
}

const base = {
  userId: 'u1',
  createdAt: '2026-08-01T08:00:00.000Z',
  updatedAt: '2026-08-01T08:00:00.000Z',
};

describe('buildHistoryCSV', () => {
  it('emits only the header when there is no data', () => {
    const csv = buildHistoryCSV(makeData());
    expect(csv).toBe('date,artifact,name,status,value,category,note,created_at');
  });

  it('escapes commas and quotes in free-text fields', () => {
    const csv = buildHistoryCSV(makeData({ checkIns: [checkIn({ note: 'A, "quoted" note' })] }));
    const lines = csv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"A, ""quoted"" note"');
    expect(lines[1]).toMatch(/^2026-08-01,mood,/);
  });

  it('quotes embedded newlines so the CSV stays valid', () => {
    const csv = buildHistoryCSV(makeData({ checkIns: [checkIn({ note: 'line one\nline two' })] }));
    expect(csv).toContain('"line one\nline two"');
    expect(csv.split('"').length).toBeGreaterThan(2);
  });

  it('lists each artifact type with its status and value', () => {
    const data = makeData({
      checkIns: [
        {
          id: 'm1',
          userId: 'u1',
          timestamp: '2026-08-02T12:00:00.000Z',
          date: '2026-08-02',
          mood: 4,
          moodScale: 5,
          emotions: ['calm', 'focused'],
          energy: 8,
          stress: 2,
        },
      ],
      mornings: [
        {
          id: 'mo1',
          userId: 'u1',
          date: '2026-08-03',
          gratitudeList: ['coffee'],
          affirmationsUsed: [],
          customAffirmations: [],
          dailyIntention: 'focus',
          createdAt: '2026-08-03T06:00:00.000Z',
        },
      ],
      habits: [
        {
          ...base,
          id: 'h1',
          name: 'Drink water',
          icon: 'water',
          color: '#00f',
          category: 'health',
          cadence: 'daily',
          targetPerPeriod: 1,
          completedDates: ['2026-08-04', '2026-08-04'],
          reminderEnabled: false,
          archived: false,
        },
      ],
      tasks: [
        {
          ...base,
          id: 't1',
          title: 'Ship report',
          category: 'work',
          priority: 'high',
          recurrence: 'none',
          completed: true,
          // Local 09:00 — the CSV files a completion under its local day.
          completedAt: new Date('2026-08-05T09:00:00').toISOString(),
        },
      ],
      routines: [
        {
          ...base,
          id: 'r1',
          name: 'Morning run',
          type: 'morning',
          days: [],
          steps: [],
          completedStepIds: [],
          active: true,
          completedDates: ['2026-08-06'],
          skippedDates: ['2026-08-07'],
        },
      ],
    });

    const csv = buildHistoryCSV(data);
    const lines = csv.split('\n').filter((l) => l.length > 0);
    expect(lines).toHaveLength(1 + 1 + 1 + 1 + 1 + 2);

    const mood = lines.find((l) => l.startsWith('2026-08-02,mood'));
    expect(mood).toContain('4');
    expect(mood).toContain('calm; focused');

    const morning = lines.find((l) => l.startsWith('2026-08-03,morning'));
    expect(morning).toContain('coffee | focus');

    const habitCount = lines.filter((l) => l.startsWith('2026-08-04,habit')).length;
    expect(habitCount).toBe(1);
    expect(lines.find((l) => l.startsWith('2026-08-04,habit'))).toContain(',2,');

    const task = lines.find((l) => l.startsWith('2026-08-05,task'));
    expect(task).toContain('Ship report');
    expect(task).toContain('completed');

    const routineDone = lines.find((l) => l.startsWith('2026-08-06,routine'));
    expect(routineDone).toContain('Morning run');
    expect(routineDone).toContain('completed');

    const routineSkip = lines.find((l) => l.startsWith('2026-08-07,routine'));
    expect(routineSkip).toContain('skipped');
  });

  it('lists a quit habit’s slips by day, saying whether they went over', () => {
    const csv = buildHistoryCSV(
      makeData({
        habits: [
          {
            ...base,
            id: 'q',
            name: 'Fewer coffees',
            icon: 'cafe-outline',
            color: '#000',
            category: 'health',
            cadence: 'daily',
            targetPerPeriod: 1,
            completedDates: [],
            reminderEnabled: false,
            archived: false,
            kind: 'quit',
            allowance: 2,
            slipLog: [
              { date: '2026-08-02', at: null },
              { date: '2026-08-03', at: null },
              { date: '2026-08-03', at: null },
              { date: '2026-08-03', at: null },
            ],
          },
        ],
      }),
    );
    expect(csv.split('\n').slice(1)).toEqual([
      '2026-08-02,habit,Fewer coffees,within_allowance,1,health,,',
      '2026-08-03,habit,Fewer coffees,slipped,3,health,,',
    ]);
  });

  it('lists the person’s own notes, which are theirs to export', () => {
    const csv = buildHistoryCSV(
      makeData({
        habits: [
          {
            ...base,
            id: 'r',
            name: 'Read',
            icon: 'book-outline',
            color: '#000',
            category: 'learning',
            cadence: 'daily',
            targetPerPeriod: 1,
            completedDates: [],
            reminderEnabled: false,
            archived: false,
            notes: { '2026-08-04': 'On the train, chapter 3' },
          },
        ],
      }),
    );
    expect(csv.split('\n')[1]).toBe(
      '2026-08-04,habit,Read,note,,learning,"On the train, chapter 3",',
    );
  });

  it('sorts rows chronologically by date', () => {
    const data = makeData({
      checkIns: [
        checkIn({ id: 'm2', date: '2026-08-10', timestamp: '2026-08-10T08:00:00.000Z' }),
        checkIn({ id: 'm1', date: '2026-08-01', timestamp: '2026-08-01T08:00:00.000Z' }),
      ],
    });
    const lines = csvToRows(buildHistoryCSV(data));
    expect(lines.map((r) => r[0])).toEqual(['2026-08-01', '2026-08-10']);
  });
});

function csvToRows(csv: string): string[][] {
  return csv
    .split('\n')
    .filter((l) => l.length > 0)
    .slice(1)
    .map((l) => l.split(','));
}
