import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";

import { accounts, sources, syncRuns, transactions } from "~/db/schema";
import { keyedHash, type LedgerKeys, seal } from "~/lib/crypto.server";
import type { Database } from "~/lib/db.server";
import { a1Range, type SheetsReader } from "~/lib/google-sheets.server";
import { redactError, SafeError } from "~/lib/redact";
import {
  type CellValue,
  mapColumns,
  type ParsedTransaction,
  parseMonzoRows,
  SheetFormatError,
} from "~/services/monzo-rows";
import { newId } from "~/services/types";

/** Rows re-read before the previous end of the sheet, to pick up recent recategorisations. */
export const TAIL_OVERLAP_ROWS = 500;
/** A run still marked `running` after this long is treated as dead. */
export const RUN_LEASE_MS = 10 * 60 * 1000;
const ROWS_PER_STATEMENT = 100;
const STATEMENTS_PER_BATCH = 20;
const IDS_PER_QUERY = 500;

export const DEFAULT_SOURCES = [
  { tabName: "Personal Account Transactions", accountId: "personal" },
  { tabName: "Joint Account Transactions", accountId: "joint" },
] as const;

export type SyncMode = "incremental" | "full";
export type SyncTrigger = "cron" | "manual";

export type SyncCounts = {
  rowsRead: number;
  inserted: number;
  updated: number;
  removed: number;
  skipped: number;
};

export type SyncOutcome =
  | ({ status: "succeeded"; runId: string } & SyncCounts)
  | ({ status: "failed"; runId: string; error: string } & SyncCounts)
  | { status: "busy" };

type SourceRow = typeof sources.$inferSelect;

function chunk<T>(items: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function runBatches(db: Database, statements: ReturnType<typeof buildUpsert>[]) {
  for (const group of chunk(statements, STATEMENTS_PER_BATCH)) {
    const [first, ...rest] = group;
    if (!first) continue;
    await db.batch([first, ...rest]);
  }
}

function buildUpsert(db: Database, rows: (typeof transactions.$inferInsert)[]) {
  return db
    .insert(transactions)
    .values(rows)
    .onConflictDoUpdate({
      target: transactions.id,
      set: {
        accountId: sql`excluded.account_id`,
        sourceId: sql`excluded.source_id`,
        occurredAt: sql`excluded.occurred_at`,
        localDate: sql`excluded.local_date`,
        month: sql`excluded.month`,
        type: sql`excluded.type`,
        category: sql`excluded.category`,
        amountPence: sql`excluded.amount_pence`,
        currency: sql`excluded.currency`,
        localAmountPence: sql`excluded.local_amount_pence`,
        localCurrency: sql`excluded.local_currency`,
        sealed: sql`excluded.sealed`,
        keyId: sql`excluded.key_id`,
        rowHash: sql`excluded.row_hash`,
        sheetRow: sql`excluded.sheet_row`,
        removedAt: sql`null`,
        updatedAt: sql`excluded.updated_at`,
      },
    });
}

/**
 * Inserts new rows and rewrites changed ones (recategorised, edited, re-keyed or
 * previously removed). Unchanged rows cost no writes.
 */
export async function upsertTransactions(
  db: Database,
  keys: LedgerKeys,
  source: Pick<SourceRow, "id" | "accountId">,
  parsed: ParsedTransaction[],
  now = new Date(),
) {
  // Monzo ids are unique; if a sheet ever repeats one, the last occurrence wins.
  const unique = [...new Map(parsed.map((row) => [row.id, row])).values()];

  const existing = new Map<string, { rowHash: string; removedAt: Date | null }>();
  for (const ids of chunk(
    unique.map((row) => row.id),
    IDS_PER_QUERY,
  )) {
    const found = await db
      .select({
        id: transactions.id,
        rowHash: transactions.rowHash,
        removedAt: transactions.removedAt,
      })
      .from(transactions)
      .where(inArray(transactions.id, ids));
    for (const row of found)
      existing.set(row.id, { rowHash: row.rowHash, removedAt: row.removedAt });
  }

  let inserted = 0;
  let updated = 0;
  const pending: (typeof transactions.$inferInsert)[] = [];

  for (const row of unique) {
    const rowHash = await keyedHash(keys, `${source.accountId}|${row.fingerprint}`);
    const before = existing.get(row.id);
    if (before && before.rowHash === rowHash && before.removedAt === null) continue;

    if (before) updated += 1;
    else inserted += 1;

    pending.push({
      id: row.id,
      accountId: source.accountId,
      sourceId: source.id,
      occurredAt: row.occurredAt,
      localDate: row.localDate,
      month: row.month,
      type: row.type,
      category: row.category,
      amountPence: row.amountPence,
      currency: row.currency,
      localAmountPence: row.localAmountPence,
      localCurrency: row.localCurrency,
      sealed: await seal(keys, row.private, row.id),
      keyId: keys.keyId,
      rowHash,
      sheetRow: row.sheetRow,
      removedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  await runBatches(
    db,
    chunk(pending, ROWS_PER_STATEMENT).map((rows) => buildUpsert(db, rows)),
  );

  return { inserted, updated, unchanged: unique.length - inserted - updated };
}

/**
 * After a full read, rows that are no longer in the sheet are marked removed
 * (not deleted). Refuses if the sheet looks truncated, so a bad read can never
 * wipe history.
 */
export async function markRemovedTransactions(
  db: Database,
  sourceId: string,
  presentIds: Set<string>,
  now = new Date(),
) {
  const active = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.sourceId, sourceId), isNull(transactions.removedAt)));

  const missing = active.map((row) => row.id).filter((id) => !presentIds.has(id));
  if (missing.length === 0) return 0;

  if (active.length >= 100 && missing.length > active.length * 0.1) {
    throw new SafeError(
      `Full read was missing ${missing.length} of ${active.length} stored rows; skipped removals. Check the sheet.`,
    );
  }

  for (const ids of chunk(missing, IDS_PER_QUERY)) {
    await db
      .update(transactions)
      .set({ removedAt: now, updatedAt: now })
      .where(inArray(transactions.id, ids));
  }
  return missing.length;
}

/** Creates the default sources from `MONZO_SHEET_ID` the first time sync runs. */
export async function ensureDefaultSources(db: Database, spreadsheetId: string | undefined) {
  const existing = await db.select({ id: sources.id }).from(sources).limit(1);
  if (existing.length > 0) return;
  if (!spreadsheetId) {
    throw new SafeError("No sources configured and MONZO_SHEET_ID is not set.");
  }
  const known = new Set((await db.select({ id: accounts.id }).from(accounts)).map((row) => row.id));
  const now = new Date();
  for (const source of DEFAULT_SOURCES) {
    if (!known.has(source.accountId)) continue;
    await db.insert(sources).values({
      id: newId(),
      spreadsheetId,
      tabName: source.tabName,
      accountId: source.accountId,
      createdAt: now,
      updatedAt: now,
    });
  }
}

async function acquireRun(
  db: Database,
  trigger: SyncTrigger,
  mode: SyncMode,
  triggeredBy: string | null,
  now: Date,
) {
  const staleBefore = new Date(now.getTime() - RUN_LEASE_MS);
  await db
    .update(syncRuns)
    .set({ status: "failed", finishedAt: now, error: "Run did not finish (timed out)." })
    .where(and(eq(syncRuns.status, "running"), lt(syncRuns.startedAt, staleBefore)));

  const id = newId();
  // Atomic: only insert when no live run exists.
  const result = await db.run(sql`
    insert into ${syncRuns} (id, "trigger", mode, status, started_at, triggered_by)
    select ${id}, ${trigger}, ${mode}, 'running', ${now.getTime()}, ${triggeredBy}
    where not exists (select 1 from ${syncRuns} where status = 'running')
  `);
  return result.rowsAffected > 0 ? id : null;
}

type SyncOptions = {
  db: Database;
  keys: LedgerKeys;
  reader: SheetsReader;
  trigger: SyncTrigger;
  mode: SyncMode;
  seedSpreadsheetId?: string;
  triggeredBy?: string | null;
  now?: Date;
};

async function readSources(
  reader: SheetsReader,
  spreadsheetId: string,
  requests: { source: SourceRow; startRow: number }[],
) {
  const ranges = requests.flatMap(({ source, startRow }) => [
    a1Range(source.tabName, "1:1"),
    a1Range(source.tabName, `A${startRow}:AZ`),
  ]);
  const values = await reader.batchGet(spreadsheetId, ranges);
  return requests.map((request, index) => ({
    ...request,
    header: (values[index * 2]?.[0] ?? []) as CellValue[],
    rows: (values[index * 2 + 1] ?? []) as CellValue[][],
  }));
}

export async function runSync(options: SyncOptions): Promise<SyncOutcome> {
  const { db, keys, reader, trigger, mode } = options;
  const now = options.now ?? new Date();
  const runId = await acquireRun(db, trigger, mode, options.triggeredBy ?? null, now);
  if (!runId) return { status: "busy" };

  const counts: SyncCounts = { rowsRead: 0, inserted: 0, updated: 0, removed: 0, skipped: 0 };

  try {
    await ensureDefaultSources(db, options.seedSpreadsheetId);
    const enabled = await db.select().from(sources).where(eq(sources.enabled, true));

    const bySheet = new Map<string, SourceRow[]>();
    for (const source of enabled) {
      bySheet.set(source.spreadsheetId, [...(bySheet.get(source.spreadsheetId) ?? []), source]);
    }

    for (const [spreadsheetId, sheetSources] of bySheet) {
      const plan = sheetSources.map((source) => {
        const full = mode === "full" || source.lastRowCount === 0;
        return {
          source,
          full,
          startRow: full ? 2 : Math.max(2, source.lastRowCount + 2 - TAIL_OVERLAP_ROWS),
        };
      });

      let reads = await readSources(reader, spreadsheetId, plan);

      // A tail read that ends before the previous end means rows were deleted
      // or the sheet was rebuilt: re-read those sources in full.
      const shrunk = reads.filter(
        (read) =>
          read.startRow > 2 && read.startRow - 2 + read.rows.length < read.source.lastRowCount,
      );
      if (shrunk.length > 0) {
        const again = await readSources(
          reader,
          spreadsheetId,
          shrunk.map(({ source }) => ({ source, startRow: 2 })),
        );
        reads = reads.map((read) => again.find((r) => r.source.id === read.source.id) ?? read);
      }

      for (const read of reads) {
        const isFull = read.startRow === 2;
        let columns: ReturnType<typeof mapColumns>;
        try {
          columns = mapColumns(read.header);
        } catch (error) {
          if (error instanceof SheetFormatError) {
            throw new SheetFormatError(`Tab "${read.source.tabName}": ${error.message}`);
          }
          throw error;
        }

        const { transactions: parsed, issues } = parseMonzoRows(read.rows, columns, read.startRow);
        counts.rowsRead += read.rows.length;
        counts.skipped += issues.length;
        if (issues.length > 0) {
          const sample = issues
            .slice(0, 5)
            .map((issue) => `row ${issue.sheetRow} (${issue.column})`)
            .join(", ");
          console.warn(`ledger sync: skipped ${issues.length} unreadable row(s): ${sample}`);
        }

        const result = await upsertTransactions(db, keys, read.source, parsed, now);
        counts.inserted += result.inserted;
        counts.updated += result.updated;

        if (isFull) {
          counts.removed += await markRemovedTransactions(
            db,
            read.source.id,
            new Set(parsed.map((row) => row.id)),
            now,
          );
        }

        await db
          .update(sources)
          .set({
            lastRowCount: read.startRow - 2 + read.rows.length,
            lastSyncedAt: now,
            ...(isFull ? { lastFullSyncAt: now } : {}),
            updatedAt: now,
          })
          .where(eq(sources.id, read.source.id));
      }
    }

    await db
      .update(syncRuns)
      .set({ status: "succeeded", finishedAt: new Date(), ...counts })
      .where(eq(syncRuns.id, runId));
    console.log(
      `ledger sync ${mode}: read ${counts.rowsRead}, +${counts.inserted} ~${counts.updated} -${counts.removed}, skipped ${counts.skipped}`,
    );
    return { status: "succeeded", runId, ...counts };
  } catch (error) {
    const message = redactError(error);
    await db
      .update(syncRuns)
      .set({ status: "failed", finishedAt: new Date(), error: message, ...counts })
      .where(eq(syncRuns.id, runId));
    console.error(`ledger sync ${mode} failed: ${message}`);
    return { status: "failed", runId, error: message, ...counts };
  }
}

/** Sundays (UTC) run a full read to catch edits to old rows and removals. */
export function cronSyncMode(scheduledTime: number): SyncMode {
  return new Date(scheduledTime).getUTCDay() === 0 ? "full" : "incremental";
}
