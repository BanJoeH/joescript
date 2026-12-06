import { Search } from "lucide-react";
import { Form, Link, useSearchParams } from "react-router";

import { FilterBar } from "~/components/dashboard/filter-bar";
import { Input } from "~/components/ui/input";
import { formatDate } from "~/lib/dates";
import { formatPence } from "~/lib/money";
import { cn } from "~/lib/utils";
import { ukToday } from "~/services/ledger-data.service";
import { readScope, requireLedger } from "~/services/request.server";
import { buildRuleSet, classify, OTHER_FLEXIBLE } from "~/services/rules";
import { resolveRange, spendingExclusion } from "~/services/spending.engine";

import type { Route } from "./+types/transactions";

const PAGE_SIZE = 50;
const MAX_QUERY = 100;

export async function loader({ request }: Route.LoaderArgs) {
  const { data } = await requireLedger(request);
  const url = new URL(request.url);
  const scope = readScope(url, "3m");
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY);
  const category = url.searchParams.get("category") ?? "";
  const ruleFilter = url.searchParams.get("rule") ?? "";
  const spendingOnly = url.searchParams.get("spending") === "1";
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);

  const { all, selected } = await data.resolveAccountIds(scope.account);
  const bounds = await data.bounds(selected);
  const range = resolveRange(scope.range, ukToday(), bounds);
  const rows = await data.load(selected, range.from, range.to, { withPrivate: true });
  const definitions = await data.rules();
  const rules = buildRuleSet(definitions);
  const categories = await data.categories();
  const ruleNames = new Map(definitions.map((rule) => [rule.id, rule.name]));
  const accountNames = new Map(all.map((account) => [account.id, account.name]));

  const needle = q.toLowerCase();
  const matching = rows
    .map((row) => {
      const exclusion = spendingExclusion(row);
      const classification = exclusion ? null : classify(rules, row);
      return { row, exclusion, classification };
    })
    .filter(({ row, exclusion, classification }) => {
      if (spendingOnly && exclusion) return false;
      if (category && row.category !== category) return false;
      if (ruleFilter) {
        if (!classification) return false;
        const hit =
          ruleFilter === "other"
            ? classification.ruleId === null
            : classification.ruleId === ruleFilter || classification.watchIds.includes(ruleFilter);
        if (!hit) return false;
      }
      if (needle) {
        const fields = row.private;
        const haystack = [
          row.payee,
          row.category,
          row.type,
          fields?.notes,
          fields?.description,
          fields?.potName,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });

  const totalPence = matching.reduce((sum, { row }) => sum + row.amountPence, 0);
  const pageCount = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);

  return {
    scope,
    accounts: all.map((account) => ({ id: account.id, name: account.name })),
    filters: { q, category, rule: ruleFilter, spendingOnly },
    categories,
    rules: definitions
      .filter((rule) => rule.enabled)
      .map((rule) => ({ id: rule.id, name: rule.name, kind: rule.kind })),
    count: matching.length,
    totalPence,
    page: current,
    pageCount,
    rows: matching
      .slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
      .map(({ row, exclusion, classification }) => ({
        id: row.id,
        date: row.occurredAt,
        payee: row.payee,
        emoji: row.private?.emoji ?? "",
        notes: row.private?.notes ?? "",
        category: row.category,
        type: row.type,
        amountPence: row.amountPence,
        currency: row.currency,
        account: accountNames.get(row.accountId) ?? row.accountId,
        match: exclusion
          ? { kind: "excluded" as const, label: `Not spending: ${exclusion}` }
          : classification?.bucket === "commitment"
            ? { kind: "commitment" as const, label: `Commitment · ${classification.label}` }
            : {
                kind: "flexible" as const,
                label: classification?.ruleId
                  ? `Flexible · ${classification.label}`
                  : `Flexible · ${OTHER_FLEXIBLE}`,
              },
        watch: (classification?.watchIds ?? []).map((id) => ruleNames.get(id) ?? id),
      })),
  };
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Transactions · Ledger" }];
}

const KIND_LABEL = {
  commitment: "Commitments",
  group: "Flexible groups",
  watch: "Watch list",
} as const;

export default function TransactionsPage({ loaderData }: Route.ComponentProps) {
  const { scope, accounts, filters, categories, rules, count, totalPence, page, pageCount, rows } =
    loaderData;
  const [searchParams] = useSearchParams();
  const pageHref = (target: number) => {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(target));
    return `?${next}`;
  };

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Transactions</h1>
        <p className="text-xs text-muted-foreground">
          {count.toLocaleString("en-GB")} matching · net {formatPence(totalPence)}
        </p>
      </header>

      <FilterBar account={scope.account} accounts={accounts} range={scope.range} />

      <Form className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]" method="get" replace>
        <input name="range" type="hidden" value={scope.range} />
        <input name="account" type="hidden" value={scope.account} />
        <div className="relative">
          <label className="sr-only" htmlFor="q">
            Search
          </label>
          <Search
            aria-hidden
            className="absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            size={16}
          />
          <Input
            className="pl-9"
            defaultValue={filters.q}
            id="q"
            maxLength={100}
            name="q"
            placeholder="Search payee, notes…"
            type="search"
          />
        </div>
        <select
          aria-label="Category"
          className="h-9 rounded-md border border-input bg-card px-2 text-sm"
          defaultValue={filters.category}
          name="category"
        >
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
        <select
          aria-label="Rule"
          className="h-9 rounded-md border border-input bg-card px-2 text-sm"
          defaultValue={filters.rule}
          name="rule"
        >
          <option value="">Any rule</option>
          {(["commitment", "group", "watch"] as const).map((kind) => (
            <optgroup key={kind} label={KIND_LABEL[kind]}>
              {rules
                .filter((rule) => rule.kind === kind)
                .map((rule) => (
                  <option key={rule.id} value={rule.id}>
                    {rule.name}
                  </option>
                ))}
              {kind === "group" ? <option value="other">{OTHER_FLEXIBLE}</option> : null}
            </optgroup>
          ))}
        </select>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm">
            <input
              defaultChecked={filters.spendingOnly}
              name="spending"
              type="checkbox"
              value="1"
            />
            Spending only
          </label>
          <button
            className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
            type="submit"
          >
            Filter
          </button>
        </div>
      </Form>

      {rows.length === 0 ? (
        <p className="rounded-[20px] border border-border bg-card p-5 text-sm text-muted-foreground shadow-soft">
          No transactions match.
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card shadow-soft">
          {rows.map((row) => (
            <li className="flex gap-3 px-4 py-3" key={row.id}>
              <span aria-hidden className="w-6 shrink-0 pt-0.5 text-center text-lg leading-none">
                {row.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate font-medium">{row.payee}</p>
                  <p
                    className={cn(
                      "shrink-0 font-semibold tabular-nums",
                      row.amountPence > 0 && "text-[var(--delta-good)]",
                    )}
                  >
                    {row.amountPence > 0 ? "+" : ""}
                    {formatPence(row.amountPence)}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatDate(row.date)} · {row.category} · {row.type} · {row.account}
                </p>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-medium",
                      row.match.kind === "commitment" && "bg-primary-soft text-primary",
                      row.match.kind === "flexible" && "bg-accent text-accent-foreground",
                      row.match.kind === "excluded" && "bg-muted text-muted-foreground",
                    )}
                  >
                    {row.match.label}
                  </span>
                  {row.watch.map((name) => (
                    <span
                      className="rounded-full border border-border px-2 py-0.5 text-muted-foreground"
                      key={name}
                    >
                      Watch · {name}
                    </span>
                  ))}
                </div>
                {row.notes ? (
                  <p className="mt-1 text-xs text-muted-foreground">{row.notes}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {pageCount > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link className="text-primary hover:underline" to={pageHref(page - 1)}>
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Page {page} of {pageCount}
          </span>
          {page < pageCount ? (
            <Link className="text-primary hover:underline" to={pageHref(page + 1)}>
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
