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
| `LEDGER_ENCRYPTION_KEY` | yes — `openssl rand -base64 32`; keep a copy in your password manager |
| `MONZO_SHEET_ID` | for sync — the id in the sheet URL after `/d/` |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | for sync — the service account key, on one line |

### Google Sheets access (read-only)

1. [console.cloud.google.com](https://console.cloud.google.com) → create a project (e.g. `ledger-joescript`).
2. APIs & Services → Library → enable **Google Sheets API** (nothing else).
3. IAM & Admin → Service accounts → Create `ledger-sheets-reader`. Grant **no** roles.
4. Open it → Keys → Add key → JSON. Download.
5. Open the **current** "Monzo Transactions" sheet (not the older one with the same
   name) → Share → paste the service account email → **Viewer**, untick "Notify".
6. `wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON` (paste the whole file) and
   `wrangler secret put MONZO_SHEET_ID`, for dev and with `--env production`. Then
   delete the downloaded file, or keep it only in a password manager.

The Sync page (Settings → Sync) shows the service account email and the sync log.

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
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `LEDGER_ENCRYPTION_KEY`,
`MONZO_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON`. Use a different
`LEDGER_ENCRYPTION_KEY` for dev and production.

GitHub environments `ledger-dev` / `ledger-production` (used by
`deploy-ledger.yml`): `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` (the **migration**
token), `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

### Database

```bash
pnpm db:generate
pnpm db:migrate          # .env.migrate.dev / LEDGER_MIGRATE_ENV
pnpm db:migrate:prod
```
