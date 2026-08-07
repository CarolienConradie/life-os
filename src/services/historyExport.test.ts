import { buildHistoryCSV, type HistoryExportData } from './historyExport';

function makeData(overrides: Partial<HistoryExportData> = {}): HistoryExportData {
  return {
    journalEntries: [],
    checkIns: [],
    mornings: [],
    reflections: [],
    habits: [],
    tasks: [],
    routines: [],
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
    const csv = buildHistoryCSV(
      makeData({
        journalEntries: [
          {
            id: 'j1',
            userId: 'u1',
            date: '2026-08-01',
            title: 'A, "quoted" title',
            body: 'some body text',
            createdAt: '2026-08-01T08:00:00.000Z',
            updatedAt: '2026-08-01T08:00:00.000Z',
          },
        ],
      }),
    );
    const lines = csv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe(
      '2026-08-01,journal,"A, ""quoted"" title",,,,some body text,2026-08-01T08:00:00.000Z',
    );
  });

  it('quotes embedded newlines so the CSV stays valid', () => {
    const csv = buildHistoryCSV(
      makeData({
        journalEntries: [
          {
            id: 'j1',
            userId: 'u1',
            date: '2026-08-01',
            body: 'line one\nline two',
            createdAt: '2026-08-01T08:00:00.000Z',
            updatedAt: '2026-08-01T08:00:00.000Z',
          },
        ],
      }),
    );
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
          completedAt: '2026-08-05T09:00:00.000Z',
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

  it('sorts rows chronologically by date', () => {
    const data = makeData({
      journalEntries: [
        {
          id: 'j2',
          userId: 'u1',
          date: '2026-08-10',
          body: 'later',
          createdAt: '2026-08-10T08:00:00.000Z',
          updatedAt: '2026-08-10T08:00:00.000Z',
        },
        {
          id: 'j1',
          userId: 'u1',
          date: '2026-08-01',
          body: 'earlier',
          createdAt: '2026-08-01T08:00:00.000Z',
          updatedAt: '2026-08-01T08:00:00.000Z',
        },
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
