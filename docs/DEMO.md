# The 60-second demo

What to show someone who has one minute, and what to say while it runs. Every
claim here is one the repo can back on the spot — the point of the script is
that nothing in it has to be taken on trust.

## Before you start

```bash
nvm use                       # Node 22
npm install
```

Two things worth knowing, because they will otherwise bite mid-demo:

- **The repo lives on an iCloud-synced path.** `npm test` and `expo start` can
  hang there. Mirror it first and run from the copy:
  ```bash
  rsync -a --delete --exclude .git --exclude node_modules \
    ~/Documents/vibe-projects/life-os/ /private/tmp/lifeos-demo/
  cd /private/tmp/lifeos-demo && npm ci
  ```
- **Demo mode has no conflicts, by design.** `currentUserId()` returns `null`
  for the demo account, so there is no server to race and nothing to overwrite.
  The conflict beat below needs a signed-in account; the other three work from
  demo mode.

### Setting up the conflict demo

Do this before anyone is watching. It takes about five minutes and it does not
touch your hosted project — the whole backend is a throwaway Docker stack.

```bash
mkdir -p /tmp/lifeos-demo/supabase && cd /tmp/lifeos-demo
# config.toml: project_id, api port 54521, db port 54522, auth enabled,
# [auth.email] enable_confirmations = false, [inbucket] enabled = false
supabase start
```

Apply the schema the way the README says, then point a build at it:

```bash
cd /private/tmp/lifeos-demo        # the mirror, not the iCloud path
psql postgresql://postgres:postgres@127.0.0.1:54522/postgres -f supabase/schema.sql
for f in supabase/migrations/*.sql; do
  psql postgresql://postgres:postgres@127.0.0.1:54522/postgres -f "$f"
done
printf 'EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54521\nEXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key from `supabase status`>\n' > .env
npm run build:web
npx serve dist --single --listen 8083 &   # device A
npx serve dist --single --listen 8084 &   # device B
```

Two ports, not two tabs: browser storage is per origin, so the same page on two
ports is two devices as far as the app is concerned.

The app has no sign-up (it is invite-only), so create the account against the
local stack's auth API, where sign-up is on:

```bash
curl -s http://127.0.0.1:54521/auth/v1/signup \
  -H "apikey: <anon key from supabase status>" -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"demo-password"}'
```

Then, in the browser: sign in to that account on 8083 and on 8084, and add a
task on A. Confirm it reached the server —

```bash
psql postgresql://postgres:postgres@127.0.0.1:54522/postgres -c 'select title, updated_at from tasks;'
```

To take A offline, reject its calls to the stack from the console. This is what
a lost connection looks like to the app, and it leaves everything else working:

```js
window.__origFetch ??= window.fetch;
window.fetch = (i, init) => {
  const u = typeof i === 'string' ? i : (i?.url ?? '');
  return u.includes('54521')
    ? Promise.reject(new TypeError('Network request failed'))
    : window.__origFetch(i, init);
};
```

Edit the task's title on A (it saves locally and the chip says "Couldn't sync"),
edit the same title on B, then restore `window.fetch = window.__origFetch` on A
and tap the sync chip. A's edit is refused, and the conflict appears under
`Profile → Overwritten edits`.

> **This stack is why `http://127.0.0.1` is allowed at all.** `supabase start`
> serves over http, and `constants/config.ts` used to require https outright —
> so the app could not be pointed at a local stack, and anything needing a real
> backend could only be exercised against a hosted project with real data in it.
> Loopback hosts are the one exception; everything else still has to be https.

---

## The script

### 0:00 — "It refuses to tell you things it cannot support" (15s)

Open the app, `Profile → Analytics`.

> Every finding declares the sample it needs. Below that line it shows the wait
> instead of the claim — "needs 4 more completed dated tasks, 11 of 15 so far".
> The claim is passed in as a thunk and only invoked once the gate passes, so
> the unsupported sentence is never constructed, not merely not rendered.

Point at `src/utils/analytics/gate.ts` if asked. The thresholds are one table,
pre-registered in `docs/ANALYTICS-PLAN.md`, and no finding relates two variables
at any sample size.

### 0:15 — "Last-write-wins keeps what it overwrote" (20s)

The one people remember. `Profile → Overwritten edits`.

> Local-first apps resolve conflicts and move on. This one shows you the edit
> that lost, next to the version that beat it, and offers it back.

Then the honest half, which is the part that lands:

> Restoring is an ordinary write with a fresh timestamp. So a restore can lose
> its own race against a device that is still editing — the app says that on the
> screen rather than leaving it in the docs.

The setup is above, under "Setting up the conflict demo". With the two ports
already open and the account signed in on both, the live beat is: edit on A
(offline), edit on B, bring A back, tap the chip, open the screen.

If you have not set it up, show the test instead — it is faster and proves more:

```bash
npx jest src/screens/ConflictsScreen.test.tsx
```

### 0:35 — "And the policy underneath it is proven, not just tested" (15s)

```bash
npx jest src/services/syncConvergence.test.ts
```

> `docs/sync.md` promises the later edit wins, whichever device it came from and
> whenever it arrives. That sentence is checked against 500 generated histories
> of two devices editing and flushing in arbitrary order — the real conditional
> write and the real merge, not a model of them.

If there is time for one more thing, this is the one to spend it on. Open
`src/services/conditionalUpdate.ts`, delete `.lte('updated_at', editedAt)`, and
re-run:

```
edit device 0 at minute 2
edit device 0 at minute 1
flush device 0
Expected: "edit-0"   Received: "edit-1"
```

> That is a real bug this repo fixed by hand in commit 5deebc0 — an edit made on
> Monday overwriting one made on Thursday because it synced later. The property
> finds it on its own and shrinks it to the three steps that show it.

### 0:50 — "And the build will not let it get slower quietly" (10s)

```bash
npm run build:web && npm run perf:budget
```

```
  ✓ JavaScript — gzip 600.9 KiB of 631.8 KiB (5.4% under)
      3 files · raw 2.23 MiB · brotli 471.8 KiB
```

> One JS chunk, no route-level splitting, so all of that is on the critical path
> for the first screen. The ceiling is committed, CI runs it on the build job,
> and raising it has to happen in the commit that needs the bytes.

---

## If they ask the obvious follow-ups

**"What is the coverage?"** 62.7% of statements over all of `src` on 10
December 2026, with floors per folder rather than one blended number —
`jest.config.js` says why. The UI layer is at 36.5% and its floor is 34%:
low, because that is the truth. 2,123 tests, 200 suites; `npm test -- --coverage`
prints today's numbers.

**"Is any of this actually running in CI?"** Three workflows. `ci.yml` on every
push and PR: typecheck, lint at zero warnings, format, knip, Jest with coverage,
then the same suite again under `Pacific/Kiritimati` and `Pacific/Pago_Pago` so a
date bug that only appears either side of UTC fails here. `db.yml` runs the
pgTAP suite when `supabase/` changes. `e2e.yml` runs the Maestro flows weekly.

**"What does it get wrong?"** Say these before they find them:

- The sync layer is last-write-wins, not a CRDT. Two authors editing the same
  record still lose a field. The conflict log makes that visible and
  recoverable on the device that lost, and since October the device that won
  sees it too, once the losing device is back online.
- The UI layer is the thin one, at 36.5%. The floor is 34% and it is enforced,
  which stops it getting worse, but it is not a claim that the screens are
  covered.
- Six modules were removed and their tables are still in `schema.sql`. The
  migrations close them to writes rather than dropping them, so existing
  projects keep their history.
- The Gemini phrasing function is optional and off by default. Undeployed, the
  feature simply does not appear.
