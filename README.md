# joescript

Personal monorepo for Joe Harrison’s Cloudflare Worker apps.

| App | Package | Live | README |
|-----|---------|------|--------|
| [Pantri](apps/pantri) | `@joescript/pantri` | [pantri.joescript.io](https://pantri.joescript.io) | [README](apps/pantri/README.md) |
| [Garden](apps/garden) | `@joescript/garden` | [garden.joescript.io](https://garden.joescript.io) | [README](apps/garden/README.md) |
| [Ledger](apps/ledger) | `@joescript/ledger` | [ledger.joescript.io](https://ledger.joescript.io) | [README](apps/ledger/README.md) |
| [Momentum](apps/momentum) | `@joescript/momentum` | [momentum.joescript.io](https://momentum.joescript.io) | [README](apps/momentum/README.md) |
| [Website](apps/website) | `@joescript/website` | [joescript.io](https://joescript.io) | [README](apps/website/README.md) |

Each app README covers screenshot, purpose, architecture, decisions, setup, and live link.

## Requirements

- Node 24+ (see `.nvmrc`)
- [pnpm](https://pnpm.io) 11.7.0 (`packageManager` in root `package.json`)

```bash
pnpm install
pnpm dev:pantri      # or dev:garden / dev:ledger / dev:momentum / dev:website
pnpm check && pnpm typecheck
```

## Shared stack

Household apps (Pantri, Garden, Momentum, Ledger) share the same shape:

- React Router 8 · React 19 · Vite 8 · Tailwind 4
- Cloudflare Workers with `nodejs_compat`
- Turso (libSQL) + Drizzle ORM
- Better Auth + Google OAuth

The portfolio site uses the same React Router / Workers / Tailwind base, without a database or auth.

Workspace packages are `apps/*` only (`pnpm-workspace.yaml`). Run app scripts with `pnpm --filter @joescript/<app> <script>` or `cd apps/<app>`.

## Secrets

- Local: `apps/<app>/.dev.vars` (gitignored) — never commit
- Deployed Workers: `wrangler secret put <NAME>` per environment, or GitHub environment secrets used by deploy workflows
- Drizzle migrate files: `apps/<app>/.env.migrate.{dev,prod,local}` (also local-only)

## CI and deploy

- **CI** (`.github/workflows/ci.yml` on `dev` / `main` and PRs): Biome, typecheck (which runs each app's codegen), vitest for every app, website and Pantri offline-shell Playwright smoke tests, Ledger signed-out smoke test, full build.
- **Deploy** (`deploy-<app>.yml`): pushes to `dev` deploy the `*-dev` Worker; pushes to `main` deploy production. Each deploy calls CI as a reusable workflow first and only migrates and deploys if it passes.
- **Migrations run before the new Worker is deployed**, so the old Worker briefly serves against the new schema (and keeps doing so if the deploy step fails). Keep migrations backward-compatible: add columns/tables first, drop them in a later release.

Dev hostnames use one subdomain level (`pantri-dev.joescript.io`, not `dev.pantri.*`) so Cloudflare free-plan SSL covers them.
