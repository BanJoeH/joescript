import { Link } from "react-router";

import { StackedMonthChart } from "~/components/charts/stacked-month-chart";
import { ExportMenu } from "~/components/dashboard/export-menu";
import { FilterBar } from "~/components/dashboard/filter-bar";
import { AmountTable, RankedBars } from "~/components/dashboard/ranked-list";
import { StatTiles } from "~/components/dashboard/stat-tiles";
import { TargetPacing } from "~/components/dashboard/target-pacing";
import { TrendCards } from "~/components/dashboard/trend-cards";
import { accountColor } from "~/lib/chart-colors";
import { formatDateTime } from "~/lib/dates";
import { getString } from "~/lib/forms.server";
import { loadDashboardView, loadPacing, readScope, requireLedger } from "~/services/request.server";
import { MAX_TARGET_POUNDS, parseTargetPence } from "~/services/rule-form";
import { createRulesService } from "~/services/rules.service";
import { createSyncStatusService } from "~/services/sync-status.service";

import type { Route } from "./+types/home";

export async function loader({ request }: Route.LoaderArgs) {
  const { db, data } = await requireLedger(request);
  const scope = readScope(new URL(request.url));
  const view = await loadDashboardView(data, scope);
  const pacing = await loadPacing(data, view.definitions, view.today);
  const lastSync = await createSyncStatusService(db).lastSuccessfulSync();

  return {
    scope,
    accounts: view.accounts,
    selected: view.selected,
    hasData: view.bounds.latestDate !== null,
    latestDate: view.bounds.latestDate,
    lastSync,
    dashboard: view.dashboard,
    pacing,
  };
}

/** One-tap targets from the dashboard: accept a suggestion or clear a target. */
export async function action({ request }: Route.ActionArgs) {
  const { db } = await requireLedger(request);
  const formData = await request.formData();
  const intent = getString(formData, "intent");
  const id = getString(formData, "ruleId");
  if (intent !== "set-target" && intent !== "clear-target") return { ok: false };

  let pence: number | null = null;
  if (intent === "set-target") {
    pence = parseTargetPence(getString(formData, "target"));
    if (
      pence === null ||
      !Number.isFinite(pence) ||
      pence <= 0 ||
      pence > MAX_TARGET_POUNDS * 100
    ) {
      return { ok: false };
    }
  }
  return { ok: await createRulesService(db).setTarget(id, pence) };
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Dashboard · Ledger" }];
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { scope, accounts, selected, hasData, lastSync, dashboard, pacing } = loaderData;
  const query = (extra: Record<string, string>) =>
    `/transactions?${new URLSearchParams({ range: scope.range, account: scope.account, ...extra })}`;

  const accountSeries = accounts
    .filter((account) => selected.includes(account.id))
    .map((account) => ({ key: account.id, label: account.name, color: accountColor(account.id) }));

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-xs text-muted-foreground">
            {lastSync ? `Last synced ${formatDateTime(lastSync)}` : "Not synced yet"}
          </p>
        </div>
        {hasData ? <ExportMenu account={scope.account} range={scope.range} /> : null}
      </header>

      {hasData ? <TargetPacing pacing={pacing} /> : null}

      <FilterBar account={scope.account} accounts={accounts} range={scope.range} />

      {!hasData ? (
        <section className="rounded-[20px] border border-border bg-card p-5 shadow-soft">
          <h2 className="font-semibold">No transactions yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Spending appears here after the first sync of the Monzo sheet.{" "}
            <Link className="text-primary hover:underline" to="/sync">
              Go to Sync
            </Link>
            .
          </p>
        </section>
      ) : (
        <>
          <StatTiles headline={dashboard.headline} />

          <div className="grid gap-4 lg:grid-cols-2">
            <StackedMonthChart
              data={dashboard.monthly.map((row) => ({
                month: row.month,
                partial: row.partial,
                ...row.byAccount,
              }))}
              description="Spending each month, by account."
              series={accountSeries}
              title="Monthly spending"
            />
            <StackedMonthChart
              data={dashboard.monthly.map((row) => ({
                month: row.month,
                partial: row.partial,
                commitments: row.commitments,
                flexible: row.flexible,
              }))}
              description="Commitments are bills and regular payees; the rest is flexible."
              series={[
                { key: "commitments", label: "Commitments", color: "var(--series-commitment)" },
                { key: "flexible", label: "Flexible", color: "var(--series-flexible)" },
              ]}
              title="Commitments vs flexible"
            />
          </div>

          <TrendCards trends={dashboard.trends} />

          <div className="grid gap-4 lg:grid-cols-2">
            <RankedBars
              empty="No spending in this range."
              items={dashboard.categories.map((row) => ({
                key: row.category,
                label: row.category,
                total: row.total,
                count: row.count,
                to: query({ category: row.category, spending: "1" }),
              }))}
              title="Spending by category"
            />
            <div className="flex flex-col gap-4">
              <AmountTable
                description="Rules you can edit on the Rules page."
                empty="No watch-list rules."
                rows={dashboard.watch.map((row) => ({
                  key: row.id,
                  label: row.name,
                  total: row.total,
                  count: row.count,
                  to: query({ rule: row.id }),
                }))}
                title="Watch list"
              />
              <AmountTable
                empty="No spending in this range."
                rows={dashboard.topPayees.map((row) => ({
                  key: row.payee,
                  label: row.payee,
                  total: row.total,
                  count: row.count,
                  to: query({ q: row.payee, spending: "1" }),
                }))}
                title="Top 15 payees"
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
