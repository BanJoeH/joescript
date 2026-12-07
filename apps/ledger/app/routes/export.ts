import {
  bucketTotals,
  type ExportInput,
  exportFilename,
  toCsv,
  toMarkdown,
} from "~/services/export";
import { loadDashboardView, readScope, requireLedger } from "~/services/request.server";

import type { Route } from "./+types/export";

/** Downloads a summary of the dashboard view. Totals only unless `payees=1`. */
export async function loader({ request }: Route.LoaderArgs) {
  const { data } = await requireLedger(request);
  const url = new URL(request.url);
  const scope = readScope(url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "md";
  const includePayees = url.searchParams.get("payees") === "1";

  const view = await loadDashboardView(data, scope);
  const input: ExportInput = {
    dashboard: view.dashboard,
    accounts: view.accounts.filter((account) => view.selected.includes(account.id)),
    generatedOn: view.today,
    latestDate: view.bounds.latestDate,
    buckets: bucketTotals(view.rows, view.rules, view.range),
  };
  const body =
    format === "csv" ? toCsv(input, { includePayees }) : toMarkdown(input, { includePayees });

  return new Response(body, {
    headers: {
      "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFilename(input, format)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
