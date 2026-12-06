import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { createdAtColumn, idColumn, updatedAtColumn } from "./columns";

/** A bank account whose transactions Ledger imports. Seeded by migration. */
export const accounts = sqliteTable("accounts", {
  /** Stable slug, e.g. `personal`, `joint`. */
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["personal", "joint"] }).notNull(),
  /** Owner's email for personal accounts; null for joint. */
  ownerEmail: text("owner_email"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
});

/** One tab of a Monzo Google Sheets export, read-only. */
export const sources = sqliteTable("sources", {
  id: idColumn(),
  spreadsheetId: text("spreadsheet_id").notNull(),
  tabName: text("tab_name").notNull(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  /** Data rows (excluding the header) seen on the last successful read. */
  lastRowCount: integer("last_row_count").notNull().default(0),
  lastSyncedAt: integer("last_synced_at", { mode: "timestamp_ms" }),
  lastFullSyncAt: integer("last_full_sync_at", { mode: "timestamp_ms" }),
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
});

export const transactions = sqliteTable(
  "transactions",
  {
    /** Monzo `tx_…` id. */
    id: text("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull(),
    /** UK calendar date `YYYY-MM-DD`. */
    localDate: text("local_date").notNull(),
    /** UK calendar month `YYYY-MM`. */
    month: text("month").notNull(),
    type: text("type").notNull(),
    category: text("category").notNull(),
    /** Negative = money out. Whole pence. */
    amountPence: integer("amount_pence").notNull(),
    currency: text("currency").notNull(),
    localAmountPence: integer("local_amount_pence"),
    localCurrency: text("local_currency"),
    /** AES-GCM sealed JSON of the identifying fields (name, description, notes, …). */
    sealed: text("sealed").notNull(),
    /** Fingerprint of the key that sealed the row. */
    keyId: text("key_id").notNull(),
    /** HMAC of the sheet row, so unchanged rows are never rewritten. */
    rowHash: text("row_hash").notNull(),
    sheetRow: integer("sheet_row").notNull(),
    removedAt: integer("removed_at", { mode: "timestamp_ms" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    index("transactions_account_date_idx").on(table.accountId, table.localDate),
    index("transactions_month_idx").on(table.month),
    index("transactions_source_idx").on(table.sourceId),
  ],
);

export const syncRuns = sqliteTable(
  "sync_runs",
  {
    id: idColumn(),
    trigger: text("trigger", { enum: ["cron", "manual"] }).notNull(),
    mode: text("mode", { enum: ["incremental", "full"] }).notNull(),
    status: text("status", { enum: ["running", "succeeded", "failed"] }).notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    rowsRead: integer("rows_read").notNull().default(0),
    inserted: integer("inserted").notNull().default(0),
    updated: integer("updated").notNull().default(0),
    removed: integer("removed").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    /** Redacted: never contains payees, descriptions or amounts. */
    error: text("error"),
    triggeredBy: text("triggered_by"),
  },
  (table) => [
    index("sync_runs_started_idx").on(table.startedAt),
    index("sync_runs_running_idx").on(table.status).where(sql`${table.status} = 'running'`),
  ],
);

/**
 * Editable classification rules. A rule matches a spending row when its
 * category list contains the row's category OR its pattern matches the payee,
 * AND its exclude pattern does not match the payee.
 */
export const rules = sqliteTable(
  "rules",
  {
    id: idColumn(),
    kind: text("kind", { enum: ["commitment", "group", "watch"] }).notNull(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    /** JSON array of category names. */
    categories: text("categories", { mode: "json" }).$type<string[]>().notNull().default([]),
    pattern: text("pattern"),
    excludePattern: text("exclude_pattern"),
    caseInsensitive: integer("case_insensitive", { mode: "boolean" }).notNull().default(false),
    /** Optional monthly target for flexible groups and watch-list items, in pence. */
    monthlyTargetPence: integer("monthly_target_pence"),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [index("rules_kind_order_idx").on(table.kind, table.sortOrder)],
);
