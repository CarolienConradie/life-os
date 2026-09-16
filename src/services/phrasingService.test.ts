import { finding } from '@/utils';

// `mock`-prefixed so jest allows the factory to close over them.
const mockInvoke = jest.fn();
const mockState = { configured: true };

jest.mock('@/services/supabase', () => ({
  get isSupabaseConfigured() {
    return mockState.configured;
  },
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } },
}));

// After the mock: the service binds its collaborators at module load.
import { phraseFindings } from './phrasingService';

const ready = finding({
  id: 'routine-adherence-r1',
  title: 'Morning flow',
  n: 30,
  gate: 10,
  statement: () => 'Run on 12 of 30 scheduled days (40%).',
  detail: () => '12 finished, 2 skipped, 4 replaced.',
});

const waiting = finding({
  id: 'routine-stop-r1',
  title: 'Where it stops',
  n: 0,
  gate: 6,
  statement: () => 'never built',
});

beforeEach(() => {
  mockInvoke.mockReset();
  mockState.configured = true;
});

function reply(text: string) {
  mockInvoke.mockResolvedValue({ data: { text, model: 'gemini-2.5-flash' }, error: null });
}

describe('what leaves the device', () => {
  it('sends only gated sentences — no findings, no raw data, no identifiers', async () => {
    reply('The morning routine ran on 12 of 30 scheduled days.');
    await phraseFindings([ready, waiting]);

    const [name, options] = mockInvoke.mock.calls[0]!;
    expect(name).toBe('phrase-findings');
    const body = (options as { body: Record<string, unknown> }).body;
    // Sources only: the function uses its own instruction and ignores any sent.
    expect(body).toEqual({
      sources: [
        {
          statement: 'Run on 12 of 30 scheduled days (40%).',
          detail: '12 finished, 2 skipped, 4 replaced.',
        },
      ],
    });
    // The ungated finding's claim was never constructed, so it cannot be sent.
    expect(JSON.stringify(body)).not.toContain('never built');
  });

  it('asks for nothing when nothing has cleared its gate', async () => {
    const outcome = await phraseFindings([waiting]);
    expect(outcome.status).toBe('nothing-to-say');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('asks for nothing with no backend configured', async () => {
    mockState.configured = false;
    expect((await phraseFindings([ready])).status).toBe('unavailable');
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});

describe('what is allowed back', () => {
  it('returns a faithful paragraph, attributed to the model that wrote it', async () => {
    reply('The morning routine ran on 12 of 30 scheduled days.');
    const outcome = await phraseFindings([ready]);
    expect(outcome).toEqual({
      status: 'ok',
      summary: {
        text: 'The morning routine ran on 12 of 30 scheduled days.',
        model: 'gemini-2.5-flash',
      },
    });
  });

  it('discards a paragraph that invents a figure, even a plausible one', async () => {
    reply('The morning routine ran on 12 of 30 days, down from 18 last month.');
    const outcome = await phraseFindings([ready]);
    expect(outcome).toMatchObject({ status: 'rejected' });
    expect(outcome).toHaveProperty('reason', expect.stringContaining('18'));
  });

  it('discards advice', async () => {
    reply('It ran on 12 of 30 days — you should try to be more consistent.');
    expect((await phraseFindings([ready])).status).toBe('rejected');
  });

  it('discards an explanation the app refuses to compute', async () => {
    reply('It ran on 12 of 30 days because 4 were replaced.');
    expect((await phraseFindings([ready])).status).toBe('rejected');
  });

  it('treats an upstream failure as an absent addition, not an error to show', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: new Error('502') });
    expect((await phraseFindings([ready])).status).toBe('unavailable');
  });

  it('survives a malformed response', async () => {
    mockInvoke.mockResolvedValue({ data: { text: 42 }, error: null });
    expect((await phraseFindings([ready])).status).toBe('unavailable');
  });

  it('survives the call throwing outright', async () => {
    mockInvoke.mockRejectedValue(new Error('offline'));
    expect((await phraseFindings([ready])).status).toBe('unavailable');
  });
});
