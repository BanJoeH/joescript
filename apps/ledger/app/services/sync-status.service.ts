import { and, count, desc, eq, isNull, ne } from "drizzle-orm";

import { accounts, sources, syncRuns, transactions } from "~/db/schema";
import type { Database } from "~/lib/db.server";

export function createSyncStatusService(db: Database) {
  return {
    async lastSuccessfulSync() {
      const [run] = await db
        .select({ finishedAt: syncRuns.finishedAt })
        .from(syncRuns)
        .where(eq(syncRuns.status, "succeeded"))
        .orderBy(desc(syncRuns.startedAt))
        .limit(1);
      return run?.finishedAt ?? null;
    },

    async recentRuns(limit = 20) {
      return db.select().from(syncRuns).orderBy(desc(syncRuns.startedAt)).limit(limit);
    },

    async sources() {
      return db
        .select({
          id: sources.id,
          tabName: sources.tabName,
          accountName: accounts.name,
          enabled: sources.enabled,
          lastRowCount: sources.lastRowCount,
          lastSyncedAt: sources.lastSyncedAt,
          lastFullSyncAt: sources.lastFullSyncAt,
        })
        .from(sources)
        .innerJoin(accounts, eq(accounts.id, sources.accountId))
        .orderBy(accounts.sortOrder);
    },

    async storedCounts(currentKeyId: string) {
      const [active] = await db
        .select({ value: count() })
        .from(transactions)
        .where(isNull(transactions.removedAt));
      const [staleKey] = await db
        .select({ value: count() })
        .from(transactions)
        .where(and(isNull(transactions.removedAt), ne(transactions.keyId, currentKeyId)));
      return { active: active?.value ?? 0, staleKey: staleKey?.value ?? 0 };
    },
  };
}
