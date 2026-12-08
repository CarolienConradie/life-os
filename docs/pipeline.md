# Pipeline & Environments

## Branch Strategy

| Branch                                   | Environment | Deploys to                           |
| ---------------------------------------- | ----------- | ------------------------------------ |
| `main`                                   | Production  | `https://carolien-lifeos.vercel.app` |
| `feature/*`, `fix/*`, etc. (PR branches) | Preview     | Unique Vercel Preview URL per PR     |

There is no `staging` branch. There was one, and this document described a
`PR → staging → main` flow built on it — but it had been 188 commits behind
`main` and held nothing that `main` did not, for months. A branch nobody merges
to is not an environment; it is a thing to forget to delete. It was deleted on
2026-09-21 (tip `ae37d50`, restorable with
`git push origin ae37d50:refs/heads/staging` if this turns out to be wrong).

## How It Works

1. **Create a PR** → GitHub Actions runs CI (typecheck, lint, format check, tests, build)
2. **Vercel automatically deploys** a preview version with a unique URL, commented on the PR
3. **Merge to `main`** → Vercel deploys to production

## CI Workflow (`.github/workflows/ci.yml`)

Triggers on a push to `main`, and on any open or updated PR —
except when the change touches nothing but Markdown, `docs/`, `showcase/`,
`.maestro/` or the licence, which cannot break a typecheck, a test or a bundle.

Jobs:

- `check` — typecheck, lint (warnings fail), format check, tests with coverage,
  and `knip` for files, exports and dependencies nothing reaches
- `build` — `npm run build:web`, which is what proves the Metro bundle compiles
  with no Supabase configuration at all
- `changes` → `data-science` — pytest and ruff, and only when `data-science/`
  changed; setting up Python costs about a minute a React component cannot
  benefit from

Two more workflows, both path- or schedule-gated:

- `db.yml` — schema, every migration twice, then the pgTAP suite, when
  `supabase/` changes
- `e2e.yml` — the Maestro flows on an Android emulator, weekly and on demand

Nothing _enforces_ that these pass before a merge — see branch protection
below. The pre-push hook (`npm run verify`) is what catches a red build in
practice.

## Vercel Setup (one-time)

1. Go to [vercel.com](https://vercel.com) and import this GitHub repo
2. Set **Production Branch** to `main`
3. Configure environment variables under each environment:

| Variable                        | Preview                   | Production                   |
| ------------------------------- | ------------------------- | ---------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`      | Preview Supabase URL      | Production Supabase URL      |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Preview Supabase anon key | Production Supabase anon key |

You can use the same Supabase project for both, or set up separate ones for isolation.

4. Vercel's GitHub app will automatically:
   - Deploy every PR → Preview URL (with comment on the PR)
   - Deploy `main` → Production

## Response headers

`vercel.json` sets them for every path. JSON takes no comments, so the reasoning
lives here.

**Content-Security-Policy.** `default-src 'self'` with these exceptions:

| Directive                                                        | Why                                                                                                                                                                                                                             |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `script-src 'self'`                                              | No inline script at all — that is why `scripts/pwaHtml.mjs` writes the service-worker registration to `sw-register.js` instead of a `<script>` block.                                                                           |
| `style-src 'self' 'unsafe-inline'`                               | Unavoidable: react-native-web styles elements with inline `style` attributes, and Expo's own template ships a `<style>` block.                                                                                                  |
| `connect-src` Supabase + Sentry                                  | The REST and realtime endpoints (`https:` and `wss:`), and the Sentry ingest hosts if a DSN is configured. `*.supabase.co` rather than the project's own host because the URL is a build-time variable and this file is static. |
| `img-src`/`media-src` `data:` and `blob:`                        | Icons and the rendered sounds are inlined by the bundler.                                                                                                                                                                       |
| `font-src 'self' data:`                                          | The Ionicons face, served from `/assets`.                                                                                                                                                                                       |
| `frame-ancestors 'none'`, `base-uri 'none'`, `object-src 'none'` | Nothing embeds the app, rewrites its base URL, or needs plugins.                                                                                                                                                                |

Checked against a real `npm run build:web`, served locally with exactly these
headers: the welcome screen and demo mode both render with no CSP violation in
the console and no blocked request. (One service-worker registration error
appears, identically with and without the headers — it is the harness, not the
policy.)

**The rest.** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: no-referrer`, a `Permissions-Policy` that turns off every
sensor and payment API, `Cross-Origin-Opener-Policy`/`-Resource-Policy:
same-origin`, and HSTS for two years.

**If you add a service the app talks to**, add its origin to `connect-src` —
the browser fails the request silently otherwise, which reads as "sync is
broken" rather than as a configuration error.

## Branch Protection (not yet enabled)

GitHub restricts branch protection on private repositories to paid plans, so
while this repo was private the API returned 403 and none of the rules below
were in force. CI cannot block a merge until they are — which is also why
`paths-ignore` in ci.yml is safe: a skipped run has nothing to block. They are
what to turn on now that the repo is public.

### `main` branch

- Require `check` and `build` CI jobs to pass
- Require status check from Vercel
- Require linear history
- Require PR approval before merging

## Which URL actually serves LifeOS

**`carolien-lifeos.vercel.app` is production** — the address to link from the
portfolio, the showcase and anywhere else. It serves the Expo web build
(verified: `_expo` markers, `<title>LifeOS`).

**`planner-app-lake-beta.vercel.app` is the old address, and still works.** It
serves the same deployment, side by side, on purpose. A browser keeps each
site's storage separately per address — the app's cache, the sign-in session
and the sync outbox — so redirecting it straight away would strand any change
a device had not yet synced. The plan:

1. On each device, open the old address and wait for the sync chip to show
   nothing pending.
2. Then add a host redirect to `vercel.json` (old → new, 308), and drop the old
   origin from `DEFAULT_ORIGINS` in `supabase/functions/phrase-findings`.

Until step 2 both addresses are production; nothing else needs to change.

**`lifeos-app.vercel.app`, `uselifeos.vercel.app` and
`lifeos-planner.vercel.app` are not this app** — they are other people's
projects. "LifeOS" is a crowded name on Vercel, which is why the address
carries a name.

**`life-os.vercel.app` does not.** That domain is attached to a different Vercel
project and currently returns the Supabase Auth starter template ("Welcome to
Supabase"). Do not link it from the portfolio, the showcase, or anywhere else
until it is re-imported against this repo — a visitor lands on a stranger's
starter app. The check below is how to confirm either way.

## Verifying a deployment is the real PWA

The Expo web build is a static PWA served from `dist/` (bundle at `/_expo/static/js/web/…`).
A deployed URL serving the **Supabase Auth Next.js starter template** instead looks
completely different (`/_next/static/…`, "Welcome to Supabase Auth") and has no LifeOS
tasks at all — it must not be mistaken for a deployment of this repo.

```sh
# Should print Expo/PWA markers. If it prints `_next` / "Welcome to Supabase Auth",
# the Vercel project is linked to the wrong repo or has a stale deployment.
curl -s https://carolien-lifeos.vercel.app | rg "_expo|manifest" || echo "WRONG APP SERVED"
```

Also confirm the Supabase project is baked into the served bundle:

```sh
curl -s https://carolien-lifeos.vercel.app/_expo/static/js/web/*.js | rg -o "htsbvzzplkbdrrimnkph" | head -1
```

## Troubleshooting: devices not syncing

**First check the URL both devices open.** If it serves the wrong app (see above),
nothing the app does there relates to LifeOS — sync is meaningless until the correct
PWA is deployed.

To fix a wrong/stale production deployment (all in the Vercel dashboard):

1. Open the Vercel project that owns `life-os.vercel.app` and confirm it's linked to
   the repo `CarolienConradie/life-os` (not a Supabase-template repo). As of
   2026-09-01 it is **not** — it still serves the template. Re-import it, or keep
   production on the `planner-app-*` URL and retire the domain.
2. Set env vars for **Production**: `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` (values in the local `.env`).
3. Confirm Build Command `npm run build:web` and Output Directory `dist`.
4. Trigger a redeploy, then on each device fully close/reinstall the installed PWA so
   the stale service worker is cleared before reloading.

Once both devices load the real PWA with the same account, sync converges via the
durable outbox + 10s flush, realtime streaming (migration `0028`), and the foreground
re-pull. If tasks still don't converge after that, check:

- both devices are signed into the **same email** (tasks are `user_id`-scoped, and
  RLS only returns the signed-in user's rows), and
- the migrations are applied remotely (`supabase db push --yes` from a linked shell),
  in particular `0028_realtime.sql` (publication + `REPLICA IDENTITY FULL`).

## Notes

- Vercel is the single deployment target (a stale `netlify.toml` was removed)
- Local `.env` only needs Supabase values; all other config is in `app.json` and `vercel.json`
- For Supabase migrations, preview deployments share the same backend unless you set up separate Supabase projects
- `npm run build:web` is verified locally: it emits `dist/` with `index.html`, `sw.js`,
  `manifest.json`, icons and the `htsbvzzplkbdrrimnkph.supabase.co` URL inlined

## Plain-language summaries (optional)

Analytics can send its **already-computed, already-gated sentences** to a Gemini
model for a one-paragraph rewrite. Off by default; the toggle is in Settings →
Analytics. See `docs/ANALYTICS-PLAN.md` §3a for what the model is and is not
allowed to do, and why its output is verified rather than trusted.

The key lives in Supabase function secrets, never in the bundle — this app ships
as a static PWA, so anything the client holds is public.

```sh
supabase secrets set GEMINI_API_KEY=your-key
supabase db push                          # 0046: the per-user daily allowance
supabase functions deploy phrase-findings
```

Optional secrets:

- `GEMINI_MODEL` — defaults to `gemini-2.5-flash`.
- `PHRASING_DAILY_LIMIT` — paragraphs per user per day, default 30.
- `PHRASING_ALLOWED_ORIGINS` — comma-separated browser origins allowed to call
  the function; defaults to the production URL and local Expo dev servers.
  Update it if the production domain changes.

What the function enforces, tested in `src/services/phraseFindingsHandler.test.ts`:
a signed-in user (checked against Supabase Auth); a body under 16 KB of plain
sentences; its own instruction (anything in the request is ignored); the daily
allowance, counted in `phrasing_usage` by a function only `service_role` can
run, failing closed if it cannot be checked; and the same verifier the app runs
before any paragraph leaves the server.

The free tier of the Gemini API is enough for this — one short request per
Analytics view whose findings have changed, cached for the session. Note that on
the free tier Google may use prompts to improve its products; the app sends only
computed sentences, never anything the user wrote.

Without the function deployed the feature is simply unavailable: the client gets
no paragraph, renders no card, and Analytics behaves exactly as it did before.
Nothing else in the app makes a third-party request.
