// Request handling for the `phrase-findings` Edge Function.
//
// Kept free of Deno APIs so the same code runs under Deno (the deployed
// function, see ../phrase-findings/index.ts) and under the app's Jest suite
// (src/services/phraseFindingsHandler.test.ts). Everything environmental — keys,
// URLs, `fetch` — comes in through `deps`.
//
// What a request has to get past, in order, cheapest first:
//   1. method and size   — a set of findings is a few kilobytes at most
//   2. a signed-in user  — checked against Supabase Auth, not decoded here
//   3. configuration     — only after auth, so strangers learn nothing about it
//   4. well-formed sources
//   5. the user's daily allowance — one Gemini key serves every user
// and on the way out the paragraph must pass the same verifier the app runs.

import { PHRASING_INSTRUCTION, type PhrasingSource, verifyPhrasing } from './phrasingRules.ts';

export interface PhraseFindingsDeps {
  geminiApiKey: string;
  geminiModel: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** Used only to record the daily allowance; never returned or forwarded. */
  serviceRoleKey: string;
  /** Browser origins allowed to call the function. Native apps send none. */
  allowedOrigins: string[];
  /** Paragraphs per user per day. */
  dailyLimit: number;
  fetch: typeof fetch;
}

/** Sentences in, one paragraph out. Anything larger than this is not a set of
 *  findings and is refused rather than forwarded. */
const MAX_SOURCES = 40;
const MAX_SOURCE_CHARS = 6000;
/** The whole request body: forty sentences plus JSON punctuation fit easily. */
export const MAX_BODY_BYTES = 16_000;

function corsHeaders(req: Request, deps: PhraseFindingsDeps): Record<string, string> {
  const origin = req.headers.get('Origin');
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (origin && deps.allowedOrigins.includes(origin)) {
    base['Access-Control-Allow-Origin'] = origin;
  }
  return base;
}

function json(cors: Record<string, string>, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

/** The signed-in user's id, or null. The token is checked by Supabase Auth
 *  rather than decoded here — a signature this code does not verify is not a
 *  signature. */
async function signedInUser(req: Request, deps: PhraseFindingsDeps): Promise<string | null> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ') || !deps.supabaseUrl || !deps.supabaseAnonKey) return null;
  try {
    const res = await deps.fetch(`${deps.supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: auth, apikey: deps.supabaseAnonKey },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: unknown };
    return typeof user.id === 'string' ? user.id : null;
  } catch {
    return null;
  }
}

/** Count one request against the user's allowance for today. `null` when the
 *  allowance cannot be checked — treated as a refusal, not a pass. */
async function claimAllowance(userId: string, deps: PhraseFindingsDeps): Promise<boolean | null> {
  try {
    const res = await deps.fetch(`${deps.supabaseUrl}/rest/v1/rpc/claim_phrasing_request`, {
      method: 'POST',
      headers: {
        apikey: deps.serviceRoleKey,
        Authorization: `Bearer ${deps.serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_user_id: userId, p_limit: deps.dailyLimit }),
    });
    if (!res.ok) return null;
    return (await res.json()) === true;
  } catch {
    return null;
  }
}

/** Strip anything that is not a plain sentence. A payload shaped like sources
 *  but carrying objects, arrays or megabytes of text is a payload this function
 *  did not agree to forward. */
function cleanSources(raw: unknown): PhrasingSource[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_SOURCES) return null;
  const out: PhrasingSource[] = [];
  let total = 0;
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null;
    const { statement, detail } = item as Record<string, unknown>;
    if (typeof statement !== 'string' || !statement.trim()) return null;
    if (detail !== undefined && typeof detail !== 'string') return null;
    total += statement.length + (typeof detail === 'string' ? detail.length : 0);
    if (total > MAX_SOURCE_CHARS) return null;
    out.push({ statement, detail: detail as string | undefined });
  }
  return out;
}

export async function handlePhraseFindings(
  req: Request,
  deps: PhraseFindingsDeps,
): Promise<Response> {
  const cors = corsHeaders(req, deps);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(cors, { error: 'method not allowed' }, 405);

  const declared = Number(req.headers.get('Content-Length') ?? '0');
  if (declared > MAX_BODY_BYTES) return json(cors, { error: 'too large' }, 413);
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json(cors, { error: 'too large' }, 413);

  const userId = await signedInUser(req, deps);
  if (!userId) return json(cors, { error: 'unauthorized' }, 401);
  if (!deps.geminiApiKey || !deps.serviceRoleKey)
    return json(cors, { error: 'not configured' }, 503);

  let body: { sources?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return json(cors, { error: 'invalid json' }, 400);
  }
  const sources = cleanSources(body.sources);
  if (!sources) return json(cors, { error: 'invalid sources' }, 400);
  // Any `instruction` in the body is ignored. It used to be forwarded as the
  // system prompt, which turned the function into a general-purpose model for
  // anyone with an account.

  const allowed = await claimAllowance(userId, deps);
  if (allowed === null) return json(cors, { error: 'unavailable' }, 503);
  if (!allowed) return json(cors, { error: 'daily limit reached' }, 429);

  const lines = sources
    .map((s) => (s.detail ? `- ${s.statement} (${s.detail})` : `- ${s.statement}`))
    .join('\n');

  let upstream: Response;
  try {
    upstream = await deps.fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${deps.geminiModel}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': deps.geminiApiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: PHRASING_INSTRUCTION }] },
          contents: [{ role: 'user', parts: [{ text: lines }] }],
          generationConfig: {
            // Low but not zero: this is a wording task, and a deterministic
            // decode on a short prompt tends toward stilted repetition.
            temperature: 0.2,
            maxOutputTokens: 300,
            responseMimeType: 'text/plain',
          },
        }),
      },
    );
  } catch {
    return json(cors, { error: 'upstream unreachable' }, 502);
  }
  if (!upstream.ok) {
    // The upstream body can carry the key back in an error echo. Only the
    // status crosses back.
    return json(cors, { error: 'upstream failed', status: upstream.status }, 502);
  }

  let text = '';
  try {
    const data = (await upstream.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  } catch {
    return json(cors, { error: 'upstream malformed' }, 502);
  }

  const verdict = verifyPhrasing(sources, text);
  if (!verdict.ok || !verdict.text) {
    return json(cors, { error: 'rejected', reason: verdict.rejection?.reason ?? 'unknown' }, 422);
  }
  return json(cors, { text: verdict.text, model: deps.geminiModel });
}
