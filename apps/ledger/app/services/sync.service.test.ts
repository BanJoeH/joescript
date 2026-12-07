import { createClient } from "@libsql/client";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it } from "vitest";

import * as schema from "~/db/schema";
import { generateMasterKey, type LedgerKeys, loadLedgerKeys, unseal } from "~/lib/crypto.server";
import type { Database } from "~/lib/db.server";
import type { SheetsReader } from "~/lib/google-sheets.server";
import { type CellValue, MONZO_COLUMNS, type PrivateFields } from "~/services/monzo-rows";
import { cronSyncMode, runSync, TAIL_OVERLAP_ROWS } from "~/services/sync.service";

const SHEET_ID = "sheet-123";
const PERSONAL = "Personal Account Transactions";
const JOINT = "Joint Account Transactions";
const HEADER = Object.values(MONZO_COLUMNS);

let db: Database;
let keys: LedgerKeys;
let tabs: Record<string, CellValue[][]>;
let requestedRanges: string[];

function txRow(id: string, overrides: { category?: string; amount?: string; name?: string } = {}) {
  const values: Record<string, CellValue> = {
    "Transaction ID": id,
    Date: "01/03/2026",
    Time: "12:00:00",
    Type: "Card payment",
    Name: overrides.name ?? `Shop ${id}`,
    Category: overrides.category ?? "Groceries",
    Amount: overrides.amount ?? "-10.00",
    Currency: "GBP",
    Description: `SHOP ${id}`,
  };
  return HEADER.map((column) => values[column] ?? "");
}

const reader: SheetsReader = {
  async batchGet(spreadsheetId, ranges) {
    expect(spreadsheetId).toBe(SHEET_ID);
    requestedRanges.push(...ranges);
    return ranges.map((range) => {
      const match = range.match(/^'(.+)'!(.+)$/);
      if (!match) throw new Error(`bad range ${range}`);
      const tab = tabs[match[1]?.replace(/''/g, "'") ?? ""] ?? [];
      if (match[2] === "1:1") return tab.slice(0, 1);
      const start = Number(match[2]?.match(/^A(\d+):/)?.[1]);
      return tab.slice(start - 1);
    });
  },
};

function sync(mode: "incremental" | "full" = "incremental") {
  return runSync({ db, keys, reader, trigger: "manual", mode, seedSpreadsheetId: SHEET_ID });
}

async function stored() {
  return db.select().from(schema.transactions).orderBy(asc(schema.transactions.id));
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  const local = drizzle({ client, schema });
  await migrate(local, { migrationsFolder: "./drizzle" });
  db = local as unknown as Database;
  keys = await loadLedgerKeys(generateMasterKey());
  requestedRanges = [];
  tabs = {
    [PERSONAL]: [HEADER, txRow("tx_a"), txRow("tx_b")],
    [JOINT]: [HEADER, txRow("tx_j", { category: "Bills", amount: "-50.00" })],
  };
});

describe("runSync upsert", () => {
  it("imports both tabs on the first run, tagged by account, with private fields encrypted", async () => {
    const outcome = await sync();
    expect(outcome).toMatchObject({ status: "succeeded", inserted: 3, updated: 0, rowsRead: 3 });

    const rows = await stored();
    expect(rows.map((r) => [r.id, r.accountId, r.amountPence])).toEqual([
      ["tx_a", "personal", -1000],
      ["tx_b", "personal", -1000],
      ["tx_j", "joint", -5000],
    ]);
    const first = rows[0];
    if (!first) throw new Error("missing row");
    expect(first.sealed).not.toContain("Shop");
    const fields = await unseal<PrivateFields>(keys, first.sealed, first.id);
    expect(fields.name).toBe("Shop tx_a");
  });

  it("writes nothing when the sheet has not changed", async () => {
    await sync();
    const before = await stored();
    const outcome = await sync();
    expect(outcome).toMatchObject({ status: "succeeded", inserted: 0, updated: 0 });
    expect((await stored()).map((r) => r.updatedAt.getTime())).toEqual(
      before.map((r) => r.updatedAt.getTime()),
    );
  });

  it("updates a row in place when Monzo rewrites it after a recategorisation", async () => {
    await sync();
    tabs[PERSONAL] = [HEADER, txRow("tx_a", { category: "Eating out" }), txRow("tx_b")];
    const outcome = await sync();
    expect(outcome).toMatchObject({ inserted: 0, updated: 1 });
    const rows = await stored();
    expect(rows.find((r) => r.id === "tx_a")?.category).toBe("Eating out");
    expect(rows).toHaveLength(3);
  });

  it("only re-reads the tail of the sheet on later runs", async () => {
    const many = Array.from({ length: TAIL_OVERLAP_ROWS + 100 }, (_, i) => txRow(`tx_${i}`));
    tabs[PERSONAL] = [HEADER, ...many];
    await sync();
    requestedRanges = [];
    tabs[PERSONAL] = [HEADER, ...many, txRow("tx_new")];

    const outcome = await sync();
    expect(requestedRanges).toContain(`'${PERSONAL}'!A${many.length + 2 - TAIL_OVERLAP_ROWS}:AZ`);
    expect(outcome).toMatchObject({ inserted: 1, updated: 0, rowsRead: TAIL_OVERLAP_ROWS + 1 + 1 });
  });

  it("marks rows missing from a full read as removed, and restores them if they return", async () => {
    await sync();
    tabs[PERSONAL] = [HEADER, txRow("tx_a")];
    expect(await sync("full")).toMatchObject({ removed: 1 });
    const removed = (await stored()).find((r) => r.id === "tx_b");
    expect(removed?.removedAt).toBeInstanceOf(Date);

    tabs[PERSONAL] = [HEADER, txRow("tx_a"), txRow("tx_b")];
    expect(await sync("full")).toMatchObject({ updated: 1, removed: 0 });
    expect((await stored()).find((r) => r.id === "tx_b")?.removedAt).toBeNull();
  });

  it("re-encrypts every row on a full sync after the key changes", async () => {
    await sync();
    keys = await loadLedgerKeys(generateMasterKey());
    expect(await sync("full")).toMatchObject({ inserted: 0, updated: 3 });
    expect(new Set((await stored()).map((r) => r.keyId))).toEqual(new Set([keys.keyId]));
  });

  it("records a redacted failure when a required column disappears", async () => {
    tabs[JOINT] = [HEADER.filter((h) => h !== "Amount"), ["tx_x"]];
    const outcome = await sync();
    expect(outcome.status).toBe("failed");
    const [run] = await db.select().from(schema.syncRuns);
    expect(run?.status).toBe("failed");
    expect(run?.error).toContain("Missing column(s): Amount");
  });

  it("refuses to run twice at once", async () => {
    await db.insert(schema.syncRuns).values({
      id: "live",
      trigger: "cron",
      mode: "incremental",
      status: "running",
      startedAt: new Date(),
    });
    expect(await sync()).toEqual({ status: "busy" });
    const [live] = await db.select().from(schema.syncRuns).where(eq(schema.syncRuns.id, "live"));
    expect(live?.status).toBe("running");
  });
});

describe("cronSyncMode", () => {
  it("runs a full read on Sundays only", () => {
    expect(cronSyncMode(Date.UTC(2026, 11, 6, 4, 17))).toBe("full"); // Sunday
    expect(cronSyncMode(Date.UTC(2026, 11, 7, 4, 17))).toBe("incremental");
  });
});
