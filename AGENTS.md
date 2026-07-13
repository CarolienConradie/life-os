# Pipeline & Environments

## Branch Strategy

| Branch                                   | Environment | Deploys to                                                                                 |
| ---------------------------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| `main`                                   | Production  | `https://planner-app.vercel.app` (or custom domain)                                        |
| `staging`                                | Staging     | Deploys to preview — assign a fixed domain like `staging.planner-app.vercel.app` in Vercel |
| `feature/*`, `fix/*`, etc. (PR branches) | Preview     | Unique Vercel Preview URL per PR                                                           |

## How It Works

1. **Create a PR** → GitHub Actions runs CI (typecheck, lint, format check, tests, build)
2. **Vercel automatically deploys** a preview version with a unique URL, commented on the PR
3. **Merge PR to `staging`** → Vercel deploys to the staging URL
4. **Open a PR from `staging` → `main`** → final CI + Vercel preview run
5. **Merge to `main`** → Vercel deploys to production

## CI Workflow (`.github/workflows/ci.yml`)

Triggers on:

- Push to `main`
- Push to `staging`
- Any open/synced PR

Two parallel jobs:

- `check` — typecheck, lint, format check, tests
- `build` — `npm run build:web` (verifies Metro bundle compiles)

Both must pass before merging.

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
   - Deploy `staging` → Preview (assign a fixed domain like `staging-planner-app.vercel.app` via Vercel → Domains → Assign to `staging` branch)

## Branch Protection (recommended)

### `main` branch

- Require `check` and `build` CI jobs to pass
- Require status check from Vercel
- Require linear history
- Require PR approval before merging

### `staging` branch

- Require `check` and `build` CI jobs to pass
- Require linear history

## Notes

- The `netlify.toml` is unused — Vercel is the single deployment target
- Local `.env` only needs Supabase values; all other config is in `app.json` and `vercel.json`
- For Supabase migrations, preview deployments share the same backend unless you set up separate Supabase projects
