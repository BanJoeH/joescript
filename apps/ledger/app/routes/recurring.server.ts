import { addMonths, monthOf } from "~/lib/months";
import { ukToday } from "~/services/ledger-data.service";
import { detectRecurring, yearlyChange } from "~/services/recurring";
import { requireLedger } from "~/services/request.server";
import { buildRuleSet } from "~/services/rules";

import type { Route } from "./+types/recurring";

/** Months of history scanned: enough to see yearly payments twice. */
export const RECURRING_HISTORY_MONTHS = 25;
/** Price changes this recent are called out at the top. */
const RECENT_CHANGE_MONTHS = 6;

export async function loader({ request }: Route.LoaderArgs) {
  const { data } = await requireLedger(request);
  const today = ukToday();
  const month = monthOf(today);
  const accounts = await data.accounts();
  const rows = await data.load(
    accounts.map((account) => account.id),
    addMonths(month, -(RECURRING_HISTORY_MONTHS - 1)),
    month,
  );
  const rules = buildRuleSet(await data.rules());
  const payments = detectRecurring(rows, today, rules);
  const changedSince = `${addMonths(month, -RECENT_CHANGE_MONTHS)}-01`;

  const active = payments.filter((payment) => payment.status === "active");
  return {
    today,
    accounts: accounts.map((account) => ({ id: account.id, name: account.name })),
    active,
    stopped: payments
      .filter((payment) => payment.status === "stopped")
      .sort((a, b) => b.lastDate.localeCompare(a.lastDate)),
    priceChanges: active
      .filter((payment) => payment.priceChange && payment.priceChange.since >= changedSince)
      .map((payment) => ({ ...payment, yearlyChange: yearlyChange(payment) }))
      .sort((a, b) => b.yearlyChange - a.yearlyChange),
    totals: {
      yearly: active.reduce((sum, payment) => sum + payment.yearlyCost, 0),
      commitments: active
        .filter((payment) => payment.bucket === "commitment")
        .reduce((sum, payment) => sum + payment.yearlyCost, 0),
    },
  };
}
