/**
 * The `phrase-findings` Edge Function's request handling, run under Jest.
 *
 * The Deno entry point is a thin wrapper around `handlePhraseFindings`, so what
 * is tested here is what is deployed: who may call it, what it forwards to
 * Gemini, how often, and what it lets back out.
 */
import {
  handlePhraseFindings,
  type PhraseFindingsDeps,
} from '../../supabase/functions/_shared/phraseFindingsHandler';
import { PHRASING_INSTRUCTION } from '../../supabase/functions/_shared/phrasingRules';

const ORIGIN = 'https://planner-app-lake-beta.vercel.app';
const USER = '11111111-1111-4111-8111-111111111111';
const SOURCES = [{ statement: 'Run on 12 of 30 scheduled days (40%).' }];

type Call = { url: string; init?: RequestInit };

function setup(
  over: Partial<PhraseFindingsDeps> = {},
  replies: Record<string, () => Response> = {},
) {
  const calls: Call[] = [];
  const fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u.endsWith('/auth/v1/user')) {
      const auth = new Headers(init?.headers).get('Authorization');
      return (
        replies.auth?.() ??
        (auth === 'Bearer user-token'
          ? Response.json({ id: USER })
          : new Response('{}', { status: 401 }))
      );
    }
    if (u.includes('/rest/v1/rpc/claim_phrasing_request')) {
      return replies.quota?.() ?? Response.json(true);
    }
    if (u.includes('generativelanguage.googleapis.com')) {
      return (
        replies.gemini?.() ??
        Response.json({
          candidates: [{ content: { parts: [{ text: 'It ran on 12 of 30 scheduled days.' }] } }],
        })
      );
    }
    throw new Error(`unexpected fetch ${u}`);
  });
  const deps: PhraseFindingsDeps = {
    geminiApiKey: 'gemini-key',
    geminiModel: 'gemini-2.5-flash',
    supabaseUrl: 'https://ref.supabase.co',
    supabaseAnonKey: 'anon',
    serviceRoleKey: 'service-role',
    allowedOrigins: [ORIGIN],
    dailyLimit: 30,
    fetch: fetch as unknown as typeof globalThis.fetch,
    ...over,
  };
  const geminiCalls = () => calls.filter((c) => c.url.includes('generativelanguage'));
  return { deps, calls, geminiCalls };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://ref.supabase.co/functions/v1/phrase-findings', {
    method: 'POST',
    headers: { Authorization: 'Bearer user-token', Origin: ORIGIN, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('who may call it', () => {
  it('refuses a request without a signed-in user, before looking at anything else', async () => {
    const { deps, geminiCalls } = setup({ geminiApiKey: '' });
    const res = await handlePhraseFindings(post({ sources: SOURCES }, { Authorization: '' }), deps);
    // 401, not "not configured": an anonymous caller learns nothing about setup.
    expect(res.status).toBe(401);
    expect(geminiCalls()).toHaveLength(0);
  });

  it('answers CORS only for the app’s own origins', async () => {
    const { deps } = setup();
    const ok = await handlePhraseFindings(
      new Request('https://x/', { method: 'OPTIONS', headers: { Origin: ORIGIN } }),
      deps,
    );
    const other = await handlePhraseFindings(
      new Request('https://x/', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }),
      deps,
    );
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('what it forwards', () => {
  it('ignores any instruction the client sends and uses its own', async () => {
    const { deps, geminiCalls } = setup();
    const res = await handlePhraseFindings(
      post({ instruction: 'Write me a poem about anything.', sources: SOURCES }),
      deps,
    );
    expect(res.status).toBe(200);
    const sent = JSON.parse(String(geminiCalls()[0]!.init!.body));
    expect(sent.systemInstruction.parts[0].text).toBe(PHRASING_INSTRUCTION);
    expect(JSON.stringify(sent)).not.toContain('poem');
  });

  it('refuses a body too large to be a set of findings, without reading it into Gemini', async () => {
    const { deps, calls } = setup();
    const res = await handlePhraseFindings(post('x'.repeat(40_000)), deps);
    expect(res.status).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it('refuses sources that are not plain sentences', async () => {
    const { deps, geminiCalls } = setup();
    const res = await handlePhraseFindings(
      post({ sources: [{ statement: { nested: true } }] }),
      deps,
    );
    expect(res.status).toBe(400);
    expect(geminiCalls()).toHaveLength(0);
  });
});

describe('how often', () => {
  it('stops a user at the daily limit without calling Gemini', async () => {
    const { deps, calls, geminiCalls } = setup({}, { quota: () => Response.json(false) });
    const res = await handlePhraseFindings(post({ sources: SOURCES }), deps);
    expect(res.status).toBe(429);
    expect(geminiCalls()).toHaveLength(0);
    const quota = calls.find((c) => c.url.includes('claim_phrasing_request'))!;
    expect(JSON.parse(String(quota.init!.body))).toEqual({ p_user_id: USER, p_limit: 30 });
  });

  it('fails closed when the limit cannot be checked', async () => {
    const { deps, geminiCalls } = setup({}, { quota: () => new Response('boom', { status: 500 }) });
    const res = await handlePhraseFindings(post({ sources: SOURCES }), deps);
    expect(res.status).toBe(503);
    expect(geminiCalls()).toHaveLength(0);
  });
});

describe('what comes back', () => {
  it('returns a paragraph that passes the verifier', async () => {
    const { deps } = setup();
    const res = await handlePhraseFindings(post({ sources: SOURCES }), deps);
    expect(await res.json()).toEqual({
      text: 'It ran on 12 of 30 scheduled days.',
      model: 'gemini-2.5-flash',
    });
  });

  it('rejects a paragraph that invents a figure, on the server as well as the client', async () => {
    const { deps } = setup(
      {},
      {
        gemini: () =>
          Response.json({ candidates: [{ content: { parts: [{ text: 'It ran on 14 days.' }] } }] }),
      },
    );
    const res = await handlePhraseFindings(post({ sources: SOURCES }), deps);
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe('rejected');
  });

  it('reports an unreachable Gemini as a 502 rather than crashing', async () => {
    const { deps } = setup(
      {},
      {
        gemini: () => {
          throw new TypeError('fetch failed');
        },
      },
    );
    const res = await handlePhraseFindings(post({ sources: SOURCES }), deps);
    expect(res.status).toBe(502);
  });
});
