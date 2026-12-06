# Ledger

![Ledger dashboard showing a year of household spending by account, and commitments against flexible spending. Sample data.](docs/screenshot.png)

**Live:** [ledger.joescript.io](https://ledger.joescript.io) · Preview: [ledger-dev.joescript.io](https://ledger-dev.joescript.io)  
**Package:** `@joescript/ledger`

## Purpose

One private place to see where the household's money goes.

Monzo already exports every transaction to a Google Sheet. Ledger reads that sheet
once a day and turns it into the views that used to mean an afternoon in a
spreadsheet: what we spend in a normal month, how much of it is fixed, which
habits are creeping up, and where the money actually goes.

The live app sits behind Cloudflare Access and an allow-listed Google sign-in.

## Architecture

React Router on Cloudflare Workers, Turso for storage, Google for sign-in, Recharts
for charts. The Monzo sheet is read-only to Ledger: it never writes back.

| Concern | Where |
|---------|-------|
| Schema | `app/db/schema/ledger.ts` |
| Sheet sync (cron + "Sync now") | `app/services/sync.service.ts`, `app/lib/google-sheets.server.ts` |
| Sheet row parsing | `app/services/monzo-rows.ts` |
| Spending definitions and dashboard maths | `app/services/spending.engine.ts` |
| Rules (commitments, groups, watch list) | `app/services/rules.ts`, `app/routes/rules*.tsx` |
| Monthly pacing (usual month or target) | `app/services/pacing.ts`, `app/components/dashboard/target-pacing.tsx` |
| Recurring payments and price changes | `app/services/recurring.ts`, `app/routes/recurring.tsx` |
| Export for AI | `app/services/export.ts`, `app/routes/export.ts` |
| Field encryption | `app/lib/crypto.server.ts` |
| Cloudflare Access check | `app/lib/cf-access.server.ts`, `workers/app.ts` |
| Security headers, CSP | `app/lib/security-headers.server.ts` |
| Auth + allow list | `app/lib/auth.server.ts`, routes under `admin/allowed-emails` |
| Env validation | `app/lib/env.server.ts` |
| Worker entry (fetch + cron) | `workers/app.ts` |

### How a request is checked

1. Cloudflare Access sits in front of both hostnames.
2. The Worker verifies the Access JWT itself (signature, audience, issuer,
   expiry) and checks the email against the allow list. It fails closed: no
   Access config means every request gets a 503.
3. Better Auth then needs a Google session for an allow-listed email on every
   page, the export and the Sync action.
4. Cross-site form posts are refused, and every response carries a strict CSP
   and `Cache-Control: private, no-store`.

The daily sync runs from the Worker's `scheduled()` handler, which has no URL.
"Sync now" is a form post that needs an admin session.

### What is stored

Each transaction is stored with its date, month, type, Monzo category and
amounts in plain columns, so totals can be worked out in the database. Payee
name, description, notes, address and the other free-text fields are encrypted
in the Worker (AES-256-GCM, key in `LEDGER_ENCRYPTION_KEY`) before they reach
Turso. A database dump on its own shows that you spent £42 on Eating out on a
Tuesday, but not where.

## Bindings

| Name | Kind | Notes |
|------|------|-------|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | secret | Runtime database token |
| `BETTER_AUTH_SECRET` | secret | Session signing |
| `BETTER_AUTH_URL` | var | Site origin, set in `wrangler.jsonc` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | secret | Google sign-in |
| `LEDGER_ENCRYPTION_KEY` | secret | 32 random bytes, base64. Different per environment |
| `MONZO_SHEET_ID` | secret | The "Monzo Transactions" sheet id |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | secret | Read-only service account key |
| `ENFORCE_ACCESS` | var | `true` when deployed, `false` locally |
| `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` | var | From the Zero Trust application |
| Cron `17 4 * * *` | trigger | Daily incremental sync (UTC); Sundays re-read everything |

No R2, KV, Queues or Workers AI. Everything runs on the Workers Paid plan, the
Turso free tier and Cloudflare Zero Trust's free plan.

## Decisions

### Own the data and the dashboard; keep AI optional

This replaces an analysis that lived in a chat assistant. That worked, but the
dashboard and the history belonged to the assistant. Ledger keeps both in a
database and an app I control. "Export for AI" produces a summary of any view,
totals only unless payee names are ticked, to paste into whichever assistant I
use, or none.

### Read the sheet, don't connect to the bank

Monzo already maintains the Google Sheet export. Reading it with a read-only
service account, shared on that one sheet, avoids open-banking registration and
storing bank credentials.

### Definitions live in one tested module

"Spending", "full month" and "net into pots" were agreed before any code. They
are in `spending.engine.ts` with tests, and every view uses them, so the
dashboard, the transactions page and the export always agree.

### Editable rules, checked in order

What counts as a commitment, and which flexible group a payment belongs to,
changes over time, so they are rows in the database, not code. Commitments are
checked first, then groups top to bottom; the first match wins. The rules page
shows how much each rule counts and how much earlier rules take, and the editor
previews a change before it is saved. Patterns are length-capped and nested
repeats are refused, so a rule can't stall the Worker.

### No setup before it is useful

Ledger started from "where can we save?", and a tool that needs an afternoon
of configuring rarely gets used. So:

- **Rules** ship with defaults from the analysis done before Ledger existed.
  Only "Other flexible" growing large is a reason to touch them.
- **Pacing needs no targets.** The dashboard opens with this month, group by
  group, against the usual month (the median of the last six full months). The
  tick on each bar is where spending usually is by this day, learned from the
  same months, so a weekly shop or an early-month order does not look like
  overspending. Each row offers a one-tap target, 10% below usual, for the
  few things you actually want to cut.
- **Recurring payments** are found from payment history (regular gaps, steady
  amounts) with their yearly cost and recent price rises. Detection is
  deliberately cautious: a weekly shop with varying totals, or a café visited
  often, is not a subscription.

### Belt and braces on access

Allow-listed Google sign-in would be enough for most apps. This one holds a
household's finances, so Cloudflare Access is in front as well, and the payee
fields are encrypted in case the database or a backup leaks.

## Backups

Turso keeps its own restore points (see your plan for how far back). For a copy
of your own:

```bash
turso db shell ledger-prod .dump > ledger-$(date +%F).sql
```

The dump holds payee details encrypted. **It is only readable with the
`LEDGER_ENCRYPTION_KEY` it was written with**, so keep that key in a password
manager, separate from the backups. If the key is lost, the totals survive but
the payee details do not; a full sync from the sheet re-creates them under a new
key.

## Adding a partner later

v1 is one household login with two accounts (Personal and Joint). The schema
already allows more:

1. Add their email on **Settings → Invited emails** and to the Access policy.
2. They turn on Monzo's Google Sheets export and share their sheet with the
   service account email shown on the Sync page, as Viewer.
3. Add an `accounts` row (`kind` `personal`, `owner_email` theirs) and a
   `sources` row pointing at their spreadsheet id and tab. Sync reads every
   enabled source, grouped by spreadsheet.
4. Decide what each person sees. Today every allow-listed user sees every
   account. Per-person visibility would filter `resolveAccountIds` by
   `owner_email`.
5. Payments between the two personal accounts and the joint account would count
   twice. Monzo usually labels them Transfers (already excluded), but an
   "internal transfer" rule matching the other person's name would make it
   certain.

## Planned for later

- A read-only MCP endpoint, so an assistant can ask Ledger questions directly
  instead of using a pasted export. It would need its own token and the same
  totals-only default.
- A Sources page to add a partner's sheet without editing the database.
- The internal-transfer rule described above.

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
pnpm db:studio
```
