// Request handling for the `health-in` Edge Function: an app on the phone
// posts what Apple Health recorded, and it becomes rows in `health_days`.
//
// The caller has no LifeOS session, only a key made in Settings. The key can
// do one thing, add health days to the account that made it; nothing here
// answers with anything stored. docs/health.md has the whole path.
//
// Kept free of Deno APIs so the app's Jest suite runs it
// (src/services/healthIn.test.ts).

import { readHealthExport } from './healthReadings.ts';

export interface HealthInDeps {
  supabaseUrl: string;
  serviceRoleKey: string;
  fetch: typeof fetch;
}

/** A long history sent unsummarised runs to tens of MB; the function has
 *  256 MB to parse it in. */
const MAX_BYTES = 20_000_000;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function handleHealthIn(req: Request, deps: HealthInDeps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const headers = {
    apikey: deps.serviceRoleKey,
    Authorization: `Bearer ${deps.serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  // Lower-cased: a phone keyboard likes to start with a capital.
  const key = (req.headers.get('x-health-key') ?? '').trim().toLowerCase();
  const wrongKey = () => json(401, { error: 'That key is not one LifeOS knows.' });
  if (!/^lifeos_[0-9a-f]{64}$/.test(key)) return wrongKey();
  const owners = await deps.fetch(
    `${deps.supabaseUrl}/rest/v1/health_keys?select=user_id&key_hash=eq.${await sha256(key)}`,
    { headers },
  );
  if (!owners.ok) return json(502, { error: 'LifeOS could not check the key. Try again.' });
  const [owner] = (await owners.json()) as { user_id: string }[];
  if (!owner) return wrongKey();

  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) {
    return json(413, { error: 'Too much at once. Send fewer days, or turn on Summarize Data.' });
  }
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BYTES) {
      return json(413, { error: 'Too much at once. Send fewer days, or turn on Summarize Data.' });
    }
    body = JSON.parse(text);
  } catch {
    return json(400, { error: 'Not JSON. Set the export format to JSON.' });
  }
  const read = readHealthExport(body);
  if (!read) return json(400, { error: 'Not a Health Auto Export file.' });

  const saved = await deps.fetch(`${deps.supabaseUrl}/rest/v1/rpc/record_health_days`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_user: owner.user_id, p_days: read.days, p_skipped: read.skipped }),
  });
  // Not a 2xx, so the sending app lists the day as failed and offers it again.
  if (!saved.ok) return json(502, { error: 'LifeOS could not save this. Try again.' });

  return json(200, { days: read.days.length, skipped: read.skipped ?? [] });
}
