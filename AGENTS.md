# Pipeline & Environments

## Branch Strategy

| Branch | Environment | Deploys to |
|--------|-------------|------------|
| `main` | Production | `https://planner-app.vercel.app` (or custom domain) |
| `feature/*`, `fix/*`, etc. (PR branches) | Preview | Unique Vercel Preview URL per PR |

## How It Works

1. **Create a PR** → GitHub Actions runs CI (typecheck, lint, format check, tests, build)
2. **Vercel automatically deploys** a preview version with a unique URL, commented on the PR
3. **Merge to `main`** → CI runs again, then Vercel deploys to production

## CI Workflow (`.github/workflows/ci.yml`)

Triggers on:
- Push to `main`
- Any open/synced PR

Two parallel jobs:
- `check` — typecheck, lint, format check, tests
- `build` — `npm run build:web` (verifies Metro bundle compiles)

Both must pass before merging.

## Vercel Setup (one-time)

1. Go to [vercel.com](https://vercel.com) and import this GitHub repo
2. Set **Production Branch** to `main`
3. Configure environment variables under each environment:

| Variable | Preview | Production |
|----------|---------|------------|
| `EXPO_PUBLIC_SUPABASE_URL` | Preview Supabase URL | Production Supabase URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Preview Supabase anon key | Production Supabase anon key |

You can use the same Supabase project for both, or set up separate ones for isolation.

4. Vercel's GitHub app will automatically:
   - Deploy every PR → Preview URL (with comment on the PR)
   - Deploy `main` → Production

## Branch Protection (recommended)

In GitHub → Settings → Branches → Add rule for `main`:
- Require `check` and `build` CI jobs to pass
- Require status check from Vercel
- Require linear history
- Require PR approval before merging

## Notes

- The `netlify.toml` is unused — Vercel is the single deployment target
- Local `.env` only needs Supabase values; all other config is in `app.json` and `vercel.json`
- For Supabase migrations, preview deployments share the same backend unless you set up separate Supabase projects
