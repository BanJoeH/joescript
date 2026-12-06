import { Link } from "react-router";

import { StackedMonthChart } from "~/components/charts/stacked-month-chart";
import { FilterBar } from "~/components/dashboard/filter-bar";
import { AmountTable, RankedBars } from "~/components/dashboard/ranked-list";
import { StatTiles } from "~/components/dashboard/stat-tiles";
import { TrendCards } from "~/components/dashboard/trend-cards";
import { accountColor } from "~/lib/chart-colors";
import { formatDateTime } from "~/lib/dates";
import { ukToday } from "~/services/ledger-data.service";
import { readScope, requireLedger } from "~/services/request.server";
import { buildRuleSet } from "~/services/rules";
import { buildDashboard, requiredWindowStart, resolveRange } from "~/services/spending.engine";
import { createSyncStatusService } from "~/services/sync-status.service";

import type { Route } from "./+types/home";

export async function loader({ request }: Route.LoaderArgs) {
  const { db, data } = await requireLedger(request);
  const scope = readScope(new URL(request.url));

  const { all, selected } = await data.resolveAccountIds(scope.account);
  const bounds = await data.bounds(selected);
  const today = ukToday();
  const range = resolveRange(scope.range, today, bounds);
  // libsql's HTTP client is not safe for concurrent queries on one connection: run sequentially.
  const rows = await data.load(selected, requiredWindowStart(range, bounds), range.to);
  const rules = buildRuleSet(await data.rules());
  const lastSync = await createSyncStatusService(db).lastSuccessfulSync();

  return {
    scope,
    accounts: all.map((account) => ({ id: account.id, name: account.name })),
    selected,
    hasData: bounds.latestDate !== null,
    latestDate: bounds.latestDate,
    lastSync,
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

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Dashboard · Ledger" }];
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { scope, accounts, selected, hasData, lastSync, dashboard } = loaderData;
  const query = (extra: Record<string, string>) =>
    `/transactions?${new URLSearchParams({ range: scope.range, account: scope.account, ...extra })}`;

  const accountSeries = accounts
    .filter((account) => selected.includes(account.id))
    .map((account) => ({ key: account.id, label: account.name, color: accountColor(account.id) }));

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-xs text-muted-foreground">
          {lastSync ? `Last synced ${formatDateTime(lastSync)}` : "Not synced yet"}
        </p>
      </header>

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
