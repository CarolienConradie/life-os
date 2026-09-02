// Supabase Edge Function — plain-language phrasing of already-computed findings.
//
// ── Why this exists as a function rather than a fetch from the app ──────────
//
// LifeOS ships as a static PWA. Anything the client holds is public: a Gemini
// key in the bundle is a key on the internet, billable by whoever finds it. The
// Supabase anon key is fine there because row-level security makes it safe by
// design; a provider API key has no such property. So the key lives here, in
// function secrets, and the client never sees it.
//
// ── What this function is allowed to receive ────────────────────────────────
//
// Finished sentences, and nothing else. No check-ins, no tasks, no routines, no
// dates, no identifiers. The client sends what is already printed on its own
// screen. That is not a courtesy — it is the boundary that keeps the model out
// of the analysis: with no data to scan, there is no pattern for it to go
// hunting, which is exactly what `docs/ANALYTICS-PLAN.md` §2 bars.
//
// The response is verified again on the client before anything is shown. This
// function's own checks are a first pass, not the guarantee.
//
// Deploy:
//   supabase secrets set GEMINI_API_KEY=...
//   supabase functions deploy phrase-findings
//
// Without it deployed the feature simply stays off and the app is unchanged.

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-2.5-flash';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

/** Sentences in, one paragraph out. Anything larger than this is not a set of
 *  findings and is refused rather than forwarded. */
const MAX_SOURCES = 40;
const MAX_SOURCE_CHARS = 6000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

/**
 * Only a signed-in user may spend the key.
 *
 * Without this the function is an open Gemini proxy: anyone who finds the URL
 * bills the project. The token is checked against Supabase's own auth endpoint
 * rather than decoded here — a signature this function does not verify is not a
 * signature.
 */
async function isAuthenticated(req: Request): Promise<boolean> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return false;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: auth, apikey: SUPABASE_ANON_KEY },
    });
    return res.ok;
  } catch {
    return false;
  }
}

interface PhrasingSource {
  statement: string;
  detail?: string;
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
    total += statement.length + (detail?.length ?? 0);
    if (total > MAX_SOURCE_CHARS) return null;
    out.push({ statement, detail: detail as string | undefined });
  }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  if (!GEMINI_API_KEY) return json({ error: 'not configured' }, 503);
  if (!(await isAuthenticated(req))) return json({ error: 'unauthorized' }, 401);

  let body: { instruction?: unknown; sources?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid json' }, 400);
  }

  const sources = cleanSources(body.sources);
  if (!sources) return json({ error: 'invalid sources' }, 400);
  // The instruction travels with the request so it stays beside the verifier it
  // is paired with, in the app's own source, rather than drifting apart from it
  // across two deploy cadences. It is bounded here all the same.
  const instruction = typeof body.instruction === 'string' ? body.instruction.slice(0, 4000) : '';
  if (!instruction) return json({ error: 'invalid instruction' }, 400);

  const lines = sources
    .map((s) => (s.detail ? `- ${s.statement} (${s.detail})` : `- ${s.statement}`))
    .join('\n');

  const upstream = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instruction }] },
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

  if (!upstream.ok) {
    // The upstream body can carry the key back in an error echo. Only the
    // status crosses back.
    return json({ error: 'upstream failed', status: upstream.status }, 502);
  }

  const data = await upstream.json();
  const text: string =
    data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ??
    '';

  return json({ text: text.trim(), model: GEMINI_MODEL });
});
