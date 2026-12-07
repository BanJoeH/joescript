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

**Requires:** Node 24+, pnpm 11.7, the Turso CLI, a Cloudflare account on the
Workers Paid plan with `joescript.io` on it, Cloudflare Zero Trust (free plan),
a Google Cloud project, and Monzo's Google Sheets export switched on.

Nothing here costs extra: Turso's free tier, Zero Trust's free plan and Google
Cloud's free quota cover it.

### First deploy, in order

Each step is explained in the sections below.

1. **Turso:** create `ledger-dev` and `ledger-prod`, with a runtime token and a
   migration token for each.
2. **Google sign-in:** create the OAuth client and add the three redirect URIs.
3. **Google Sheets:** create the read-only service account and share the Monzo
   sheet with it.
4. **Cloudflare Access:** create the application, then put the team domain and
   AUD tag in `wrangler.jsonc` (both `vars` blocks) and commit. Until then the
   deployed Worker answers every request with 503, which is deliberate.
5. **Worker secrets:** `wrangler secret put` each one, for dev and production.
6. **GitHub environments:** `ledger-dev` and `ledger-production`, with four
   secrets each.
7. **Merge to `dev`.** CI runs, then migrations, then the deploy to
   `ledger-dev.joescript.io`.
8. **First sync:** open the site, pass Access, sign in with Google, then
   Settings → Sync → **Sync now**. The first run reads every row (about 15k rows
   takes a few seconds). After that the cron runs daily at 04:17 UTC.
9. Check the dashboard and "Other flexible" on the Rules page. Then merge
   `dev` into `main` for production and repeat step 8 there.

### Turso

```bash
turso db create ledger-dev
turso db create ledger-prod
turso db show ledger-dev --url                  # TURSO_DATABASE_URL
turso db tokens create ledger-dev               # runtime token → Worker secret
turso db tokens create ledger-dev               # migration token → GitHub + .env.migrate.dev
# …and the same for ledger-prod
```

Two tokens per database means either can be revoked without touching the
other. The runtime token lives only in the Worker; the migration token lives
only in GitHub and your local `.env.migrate.*` files.

### Google sign-in (OAuth client)

1. [console.cloud.google.com](https://console.cloud.google.com) → create a
   project (e.g. `ledger-joescript`), or reuse the Sheets one below.
2. Google Auth Platform (APIs & Services → OAuth consent screen) → **External**,
   app name "Ledger", your email as support and developer contact. Scopes: none
   beyond the defaults (`openid`, `email`, `profile`).
3. Audience → leave it in **Testing** and add your Google account (and later a
   partner's) as a **test user**. Basic scopes need no verification, and only
   test users can get past Google.
4. Clients → Create → **Web application**, with these redirect URIs:
   - `http://localhost:5173/api/auth/callback/google`
   - `https://ledger-dev.joescript.io/api/auth/callback/google`
   - `https://ledger.joescript.io/api/auth/callback/google`
5. The client id and secret become `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

Sign-in is also checked against Ledger's own allow list. The admin (the only
account that can sync or invite) is `LEDGER_ADMIN_EMAIL` in `app/lib/admin.ts`,
seeded into the allow list by `drizzle/0001_seed_admin_allowlist.sql`.

### Google Sheets access (read-only)

1. In the Google Cloud project: APIs & Services → Library → enable **Google
   Sheets API** (nothing else).
2. IAM & Admin → Service accounts → Create `ledger-sheets-reader`. Grant **no**
   roles.
3. Open it → Keys → Add key → JSON. Download.
4. Open the **current** "Monzo Transactions" sheet (not the older one with the
   same name) → Share → paste the service account email → **Viewer**, untick
   "Notify". The sheet id is the part of its URL after `/d/`.
5. Store the key as `GOOGLE_SERVICE_ACCOUNT_JSON` (step 5 below), then delete
   the downloaded file or keep it only in a password manager.

Ledger asks Google for the `spreadsheets.readonly` scope only, and the service
account can only see what is shared with it. The Sync page shows the service
account email, in case the sheet needs sharing again.

### Cloudflare Access

One Access application covers both sites. Menu names are as of December 2026;
Cloudflare moves them now and then.

1. **Zero Trust organisation.** Zero Trust → choose a team name → Free plan.
   If the account already has one (for another app), use it: a Cloudflare
   account has a single team domain.
2. **Login method.** Integrations → Identity providers → **Add new identity
   provider** → **One-time PIN**. New organisations don't get it automatically.
   An account has one One-time PIN provider, shared by every application; if
   one is already listed, whatever its name, use it.
3. **Application.** Access controls → Applications → **Add an application** →
   **Self-hosted**:
   - **Add public hostname** twice: `ledger.joescript.io` and
     `ledger-dev.joescript.io`, with no path, so the whole site is covered.
   - **Policy:** create one (or pick a reusable one from Access controls →
     Policies): action **Allow**, Include → **Emails** → your email.
   - **Login methods:** the One-time PIN provider. With only one, turn on
     instant authentication to skip the chooser.
   - **Session duration:** 1 month.
   - Don't use the one-click "Cloudflare Access" toggle in the Worker's own
     settings: it protects `workers.dev` and preview URLs, which Ledger turns
     off (`workers_dev` and `preview_urls` are `false` in `wrangler.jsonc`).
4. **Identifiers into `wrangler.jsonc`**, in both `vars` blocks, then commit.
   They are identifiers, not secrets.
   - `ACCESS_TEAM_DOMAIN`: from Zero Trust → Settings (team name and domain),
     e.g. `joescript.cloudflareaccess.com`. With or without `https://`.
   - `ACCESS_AUD`: the application's **Application Audience (AUD) Tag**:
     Access controls → Applications → the application → **Configure** →
     **Basic information** (some dashboard versions show it under Additional
     settings). A 64-character hex string; it only changes if the application
     is deleted and recreated.

The Worker checks the Access token itself (signature, audience, issuer, expiry)
and the email against Ledger's allow list. Adding someone means adding them in
three places: the Access policy, the Google test users, and Settings → Invited
emails.

### Worker secrets

From `apps/ledger`, once for dev and again with `--env production`:

```bash
pnpm exec wrangler secret put TURSO_DATABASE_URL
pnpm exec wrangler secret put TURSO_AUTH_TOKEN             # runtime token
pnpm exec wrangler secret put BETTER_AUTH_SECRET           # openssl rand -base64 32
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put LEDGER_ENCRYPTION_KEY        # openssl rand -base64 32
pnpm exec wrangler secret put MONZO_SHEET_ID
pnpm exec wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON  # paste the whole key file
```

- Secrets belong to one Worker, picked by the `wrangler.jsonc` in the folder
  you run from: `ledger-dev` without a flag, `ledger-prod` with
  `--env production`. Run from `apps/ledger`, and check the Worker name wrangler
  prints before pasting.
- Before the first deploy the Workers don't exist yet: answer yes when wrangler
  offers to create one. The first deploy fills it in and keeps the secrets.
- Check with `pnpm exec wrangler secret list` (and `--env production`): eight
  names each.
- Use a **different** `BETTER_AUTH_SECRET` and `LEDGER_ENCRYPTION_KEY` for dev
  and production.
- Save both encryption keys in your password manager now. Backups and the
  database are unreadable without them.
- `BETTER_AUTH_URL`, `ENFORCE_ACCESS` and the Access ids are plain vars in
  `wrangler.jsonc`, not secrets.

### GitHub environments

`deploy-ledger.yml` uses environments `ledger-dev` and `ledger-production`,
each with:

| Secret | Value |
|--------|-------|
| `TURSO_DATABASE_URL` | that environment's database URL |
| `TURSO_AUTH_TOKEN` | its **migration** token |
| `CLOUDFLARE_API_TOKEN` | "Edit Cloudflare Workers" template, scoped to your account and the `joescript.io` zone (the token the other apps use works) |
| `CLOUDFLARE_ACCOUNT_ID` | your account id |

Pushes to `dev` deploy `ledger-dev`; pushes to `main` deploy `ledger-prod`. CI
runs first, then migrations, then the deploy, so a red commit never migrates.

### Local development

```bash
pnpm install
cd apps/ledger
cp .dev.vars.example .dev.vars                # fill in; ENFORCE_ACCESS=false
cp .env.migrate.dev.example .env.migrate.dev  # migration token for ledger-dev
pnpm db:migrate                               # first time, and after pulling new migrations
cd ../.. && pnpm dev:ledger                   # http://localhost:5173
```

Local development uses the `ledger-dev` database, so `.dev.vars` must hold
**the same `LEDGER_ENCRYPTION_KEY` as the dev Worker**. Otherwise rows synced
by one read as "Unreadable (run a full sync)" in the other. Cloudflare Access
is skipped locally (`ENFORCE_ACCESS=false`); Google sign-in and the allow list
still apply.

| `.dev.vars` | Required |
|-------------|----------|
| `TURSO_DATABASE_URL` | yes, `ledger-dev` |
| `TURSO_AUTH_TOKEN` | yes, the runtime token |
| `BETTER_AUTH_SECRET` | yes (min 32 chars) |
| `BETTER_AUTH_URL` | `http://localhost:5173` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | yes |
| `ENFORCE_ACCESS` | `false` |
| `LEDGER_ENCRYPTION_KEY` | yes, the dev Worker's key |
| `MONZO_SHEET_ID` / `GOOGLE_SERVICE_ACCOUNT_JSON` | only to run a sync locally |

### Database

```bash
pnpm db:generate         # after changing app/db/schema
pnpm db:migrate          # ledger-dev, via .env.migrate.dev
pnpm db:migrate:prod     # ledger-prod, via .env.migrate.prod (CI normally does this)
pnpm db:studio           # browse ledger-dev
```

### Useful scripts

| Script | Purpose |
|--------|---------|
| `dev` / `build` / `typecheck` / `test` | Day-to-day |
| `test:e2e` | Signed-out smoke test against a production build |
| `deploy` / `deploy:prod` | Manual deploys (CI normally does this) |

### Troubleshooting

| Symptom | Cause |
|---------|-------|
| 503 "Ledger is not configured" | `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` are empty in `wrangler.jsonc` |
| After the Access PIN, you land on the other site (e.g. prod instead of dev) | One Access application covers both hostnames and returns you to its first one. Go to the right address yourself; your Access session already covers it. To fix: one Access application per hostname, with dev's AUD tag in the dev `vars` block |
| 403 "Forbidden" | No valid Access token, the wrong AUD tag, or an email that is not on the allow list |
| 500 on every page after a deploy | A Worker secret is missing; `wrangler tail` names it |
| Google says "access blocked" | Your account is not a test user on the OAuth consent screen |
| Sync fails with a sharing hint | The sheet is not shared with the service account email shown on the Sync page |
| Payees show "Unreadable (run a full sync)" | The encryption key changed. Run **Full sync** to re-encrypt from the sheet |
| Sync says "MONZO_SHEET_ID is not set" | The `MONZO_SHEET_ID` secret is missing on that Worker |
| Full sync says it "skipped removals" | Over 10% of stored rows were missing from the sheet, so nothing was deleted. Check the sheet (a filter, a cleared tab) before anything else |

To rotate the encryption key: set the new `LEDGER_ENCRYPTION_KEY`, then run
**Full sync**. Every row is re-encrypted from the sheet; totals are unaffected
in the meantime.
