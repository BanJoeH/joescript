import { and, asc, gte, inArray, isNull, lte, max, min, sql } from "drizzle-orm";

import { accounts, rules, transactions } from "~/db/schema";
import { type LedgerKeys, unseal } from "~/lib/crypto.server";
import { getZonedParts } from "~/lib/dates";
import type { Database } from "~/lib/db.server";
import type { MonthKey } from "~/lib/months";
import { type PrivateFields, payeeOf } from "~/services/monzo-rows";
import type { RuleDefinition } from "~/services/rules";
import type { DataBounds, EngineTransaction } from "~/services/spending.engine";
import { isSpending } from "~/services/spending.engine";

export type AccountFilter = "all" | string;

export type LoadedTransaction = EngineTransaction & {
  month: string;
  occurredAt: Date;
  currency: string;
  /** Only present when loaded with `withPrivate`. */
  private?: PrivateFields;
};

/** Today's date in the UK, `YYYY-MM-DD`. */
export function ukToday(now = new Date()) {
  const parts = getZonedParts(now);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function createLedgerDataService(db: Database, keys: LedgerKeys) {
  return {
    async accounts() {
      return db
        .select({ id: accounts.id, name: accounts.name, kind: accounts.kind })
        .from(accounts)
        .orderBy(asc(accounts.sortOrder));
    },

    /** Account ids for a filter value; unknown values fall back to every account. */
    async resolveAccountIds(filter: AccountFilter) {
      const all = await this.accounts();
      const match = all.find((account) => account.id === filter);
      return { all, selected: match ? [match.id] : all.map((account) => account.id) };
    },

    async bounds(accountIds: string[]): Promise<DataBounds> {
      if (accountIds.length === 0) return { firstMonthByAccount: {}, latestDate: null };
      const rows = await db
        .select({
          accountId: transactions.accountId,
          firstMonth: min(transactions.month),
          latestDate: max(transactions.localDate),
        })
        .from(transactions)
        .where(and(inArray(transactions.accountId, accountIds), isNull(transactions.removedAt)))
        .groupBy(transactions.accountId);

      const firstMonthByAccount: Record<string, MonthKey> = {};
      let latestDate: string | null = null;
      for (const row of rows) {
        if (row.firstMonth) firstMonthByAccount[row.accountId] = row.firstMonth;
        if (row.latestDate && (!latestDate || row.latestDate > latestDate))
          latestDate = row.latestDate;
      }
      return { firstMonthByAccount, latestDate };
    },

    async rules(): Promise<RuleDefinition[]> {
      return db.select().from(rules).orderBy(asc(rules.kind), asc(rules.sortOrder));
    },

    async categories() {
      const rows = await db
        .selectDistinct({ category: transactions.category })
        .from(transactions)
        .where(isNull(transactions.removedAt))
        .orderBy(asc(transactions.category));
      return rows.map((row) => row.category);
    },

    /**
     * Rows for the selected accounts and months. Payees are decrypted for
     * spending rows (the only rows rules and payee totals need) unless
     * `withPrivate` asks for every row's fields.
     */
    async load(
      accountIds: string[],
      from: MonthKey,
      to: MonthKey,
      options: { withPrivate?: boolean } = {},
    ): Promise<LoadedTransaction[]> {
      if (accountIds.length === 0) return [];
      const rows = await db
        .select({
          id: transactions.id,
          accountId: transactions.accountId,
          localDate: transactions.localDate,
          month: transactions.month,
          occurredAt: transactions.occurredAt,
          type: transactions.type,
          category: transactions.category,
          amountPence: transactions.amountPence,
          currency: transactions.currency,
          sealed: transactions.sealed,
        })
        .from(transactions)
        .where(
          and(
            inArray(transactions.accountId, accountIds),
            gte(transactions.month, from),
            lte(transactions.month, to),
            isNull(transactions.removedAt),
          ),
        )
        .orderBy(sql`${transactions.occurredAt} desc`);

      const out: LoadedTransaction[] = [];
      for (const { sealed, ...row } of rows) {
        if (!options.withPrivate && !isSpending(row)) {
          out.push({ ...row, payee: "" });
          continue;
        }
        let fields: PrivateFields | undefined;
        try {
          fields = await unseal<PrivateFields>(keys, sealed, row.id);
        } catch {
          // Sealed with an older key: shown without details until a full sync re-encrypts it.
          fields = undefined;
        }
        out.push({
          ...row,
          payee: fields ? payeeOf(fields) : "Unreadable (run a full sync)",
          ...(options.withPrivate && fields ? { private: fields } : {}),
        });
      }
      return out;
    },
  };
}

export type LedgerDataService = ReturnType<typeof createLedgerDataService>;
