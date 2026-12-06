# Ledger

**Live:** [ledger.joescript.io](https://ledger.joescript.io) · Preview: [ledger-dev.joescript.io](https://ledger-dev.joescript.io)  
**Package:** `@joescript/ledger`

> Work in progress. The full README (screenshot, purpose, architecture, decisions,
> backup) lands with the final milestone. Setup below is enough for a first deploy.

## Setup

**Requires:** Node 24+, pnpm 11.7, a Turso database, Google OAuth client, Cloudflare Zero Trust (free plan).

```bash
pnpm install
cp apps/ledger/.dev.vars.example apps/ledger/.dev.vars   # fill in
pnpm dev:ledger
```

### `.dev.vars`

| Variable | Required |
|----------|----------|
| `TURSO_DATABASE_URL` | yes |
| `TURSO_AUTH_TOKEN` | usually — the runtime token, not the migration token |
| `BETTER_AUTH_SECRET` | yes (min 32 chars) |
| `BETTER_AUTH_URL` | yes — local origin, e.g. `http://localhost:5173` |
| `GOOGLE_CLIENT_ID` | yes |
| `GOOGLE_CLIENT_SECRET` | yes |
| `ENFORCE_ACCESS` | `false` locally |

### Cloudflare Access

Deployed Workers refuse every request (503) until Access is configured, and 403
any request without a valid Access token.

1. Zero Trust dashboard → choose a team name → Free plan.
2. Settings → Authentication → add **One-time PIN**.
3. Access → Applications → Add → **Self-hosted**: hostnames `ledger.joescript.io`
   and `ledger-dev.joescript.io`; policy **Allow** / Include / Emails /
   your email; session duration 1 month.
4. Put the team domain (`<team>.cloudflareaccess.com`) and the application's
   **AUD tag** in `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` in `wrangler.jsonc`.

### Google OAuth redirect URIs

- `http://localhost:5173/api/auth/callback/google`
- `https://ledger-dev.joescript.io/api/auth/callback/google`
- `https://ledger.joescript.io/api/auth/callback/google`

### Deployed secrets

Per Worker (`wrangler secret put <NAME>`, add `--env production` for prod):
`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BETTER_AUTH_SECRET`,
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

GitHub environments `ledger-dev` / `ledger-production` (used by
`deploy-ledger.yml`): `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` (the **migration**
token), `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

### Database

```bash
pnpm db:generate
pnpm db:migrate          # .env.migrate.dev / LEDGER_MIGRATE_ENV
pnpm db:migrate:prod
```
