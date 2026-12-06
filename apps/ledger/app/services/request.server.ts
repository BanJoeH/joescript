import { isLedgerAdmin } from "~/lib/admin";
import { getLedgerEnv } from "~/lib/context.server";
import { loadLedgerKeys } from "~/lib/crypto.server";
import { addMonths, monthOf } from "~/lib/months";
import { requireLedgerSession } from "~/lib/session.server";
import {
  createLedgerDataService,
  type LedgerDataService,
  ukToday,
} from "~/services/ledger-data.service";
import { buildPacing } from "~/services/pacing";
import { buildRuleSet, type RuleDefinition } from "~/services/rules";
import {
  buildDashboard,
  isRangePreset,
  isSpending,
  type RangePreset,
  requiredWindowStart,
  resolveRange,
} from "~/services/spending.engine";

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

/**
 * Spending rows behind rule match counts: the last 12 months, every account.
 * Only spending rows are decrypted.
 */
export async function loadRuleWindow(data: LedgerDataService) {
  const { selected } = await data.resolveAccountIds("all");
  const bounds = await data.bounds(selected);
  const range = resolveRange("12m", ukToday(), bounds);
  const rows = await data.load(selected, range.from, range.to);
  return { range, rows: rows.filter(isSpending) };
}

/** Everything the dashboard (and its export) shows for a range and account filter. */
export async function loadDashboardView(
  data: LedgerDataService,
  scope: { range: RangePreset; account: string },
) {
  const { all, selected } = await data.resolveAccountIds(scope.account);
  const bounds = await data.bounds(selected);
  const today = ukToday();
  const range = resolveRange(scope.range, today, bounds);
  // libsql's HTTP client is not safe for concurrent queries on one connection: run sequentially.
  const rows = await data.load(selected, requiredWindowStart(range, bounds), range.to);
  const definitions = await data.rules();
  const rules = buildRuleSet(definitions);
  return {
    definitions,
    accounts: all.map((account) => ({ id: account.id, name: account.name })),
    selected,
    bounds,
    today,
    range,
    rows,
    rules,
    dashboard: buildDashboard({
      transactions: rows,
      rules,
      range,
      bounds,
      accountIds: selected,
      today,
    }),
  };
}

/** This month's targets against both accounts' spending (this month and last). */
export async function loadPacing(
  data: LedgerDataService,
  definitions: RuleDefinition[],
  today: string,
) {
  const month = monthOf(today);
  const hasTargets = definitions.some((rule) => (rule.monthlyTargetPence ?? 0) > 0);
  const rows = hasTargets
    ? await data.load(
        (await data.accounts()).map((account) => account.id),
        addMonths(month, -1),
        month,
      )
    : [];
  return buildPacing({ transactions: rows, definitions, today });
}
