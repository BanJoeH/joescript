import { isLedgerAdmin } from "~/lib/admin";
import { getLedgerEnv } from "~/lib/context.server";
import { loadLedgerKeys } from "~/lib/crypto.server";
import { requireLedgerSession } from "~/lib/session.server";
import { createLedgerDataService } from "~/services/ledger-data.service";
import { isRangePreset, type RangePreset } from "~/services/spending.engine";

export const DEFAULT_RANGE: RangePreset = "12m";

/** Signed-in, allow-listed context for a page that reads transactions. */
export async function requireLedger(request: Request) {
  const env = getLedgerEnv();
  const { session, db } = await requireLedgerSession(request, env);
  const keys = await loadLedgerKeys(env.LEDGER_ENCRYPTION_KEY);
  return {
    env,
    session,
    db,
    keys,
    data: createLedgerDataService(db, keys),
    isAdmin: isLedgerAdmin(session.user.email),
  };
}

/** `?range=` and `?account=` shared by the dashboard and transactions pages. */
export function readScope(url: URL, defaultRange: RangePreset = DEFAULT_RANGE) {
  const rawRange = url.searchParams.get("range");
  return {
    range: isRangePreset(rawRange) ? rawRange : defaultRange,
    account: url.searchParams.get("account") || "all",
  };
}
