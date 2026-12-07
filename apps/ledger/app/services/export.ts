/**
 * "Export for AI": a plain summary of the current dashboard view to paste
 * into any assistant. Totals only by default; payee names are included only
 * when asked for. Pure, so the exact output is unit-tested.
 */

import { type MonthKey, monthLongLabel } from "~/lib/months";
import { classify, type RuleSet } from "~/services/rules";
import {
  type DashboardData,
  type EngineTransaction,
  EXCLUDED_CATEGORIES,
  EXCLUDED_TYPES,
  isSpending,
  PARTIAL_MONTH_CUTOFF_DAY,
} from "~/services/spending.engine";

export type ExportFormat = "md" | "csv";

export type ExportOptions = { format: ExportFormat; includePayees: boolean };

export type BucketTotal = {
  bucket: "commitment" | "flexible";
  label: string;
  total: number;
  count: number;
};

export type ExportInput = {
  dashboard: DashboardData;
  accounts: { id: string; name: string }[];
  /** UK date the export was made, `YYYY-MM-DD`. */
  generatedOn: string;
  latestDate: string | null;
  buckets: BucketTotal[];
};

/** Spending in the range, by commitment rule or flexible group. */
export function bucketTotals(
  transactions: EngineTransaction[],
  rules: RuleSet,
  range: { from: MonthKey; to: MonthKey },
): BucketTotal[] {
  const totals = new Map<string, BucketTotal>();
  for (const tx of transactions) {
    const month = tx.localDate.slice(0, 7);
    if (!isSpending(tx) || month < range.from || month > range.to) continue;
    const { bucket, label } = classify(rules, tx);
    const key = `${bucket}:${label}`;
    const entry = totals.get(key) ?? { bucket, label, total: 0, count: 0 };
    entry.total += -tx.amountPence;
    entry.count += 1;
    totals.set(key, entry);
  }
  return [...totals.values()].sort((a, b) => a.bucket.localeCompare(b.bucket) || b.total - a.total);
}

/** 1234.5 → "1234.50": plain numbers read best by people and models alike. */
function pounds(pence: number) {
  return (pence / 100).toFixed(2);
}

function gbp(pence: number) {
  const [whole = "0", fraction] = pounds(Math.abs(pence)).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${pence < 0 ? "-" : ""}£${grouped}.${fraction}`;
}

function pct(value: number | null) {
  if (value === null) return "n/a";
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

function cell(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/[\r\n]+/g, " ");
}

function table(headers: string[], rows: string[][]) {
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map((_, index) => (index === 0 ? "---" : "---:")).join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");
}

function accountNames(input: ExportInput) {
  const shown = new Set(input.dashboard.monthly.flatMap((month) => Object.keys(month.byAccount)));
  const names = input.accounts.filter((account) => shown.has(account.id));
  return names.length > 0 ? names : input.accounts;
}

export function exportFilename(input: ExportInput, format: ExportFormat) {
  const { from, to } = input.dashboard.range;
  return `ledger-summary-${from}_to_${to}.${format}`;
}

export function toMarkdown(input: ExportInput, options: Pick<ExportOptions, "includePayees">) {
  const { dashboard } = input;
  const { headline } = dashboard;
  const accounts = accountNames(input);
  const lines: string[] = [];

  lines.push("# Household spending summary");
  lines.push("");
  lines.push(
    `Period: ${monthLongLabel(dashboard.range.from)} to ${monthLongLabel(dashboard.range.to)}. ` +
      `Accounts: ${accounts.map((account) => account.name).join(", ")}. ` +
      `Data up to ${input.latestDate ?? "n/a"}; exported ${input.generatedOn}. Amounts in GBP.`,
  );
  lines.push("");
  lines.push("## How the numbers are worked out");
  lines.push("");
  lines.push(
    `- Spending is money out, excluding ${[...EXCLUDED_TYPES].join(", ")} and the categories ${[...EXCLUDED_CATEGORIES].join(" and ")}.`,
  );
  lines.push(
    `- A month is partial if it is an account's first month, or the latest month when the latest payment is before the ${PARTIAL_MONTH_CUTOFF_DAY}th. Averages use full months only.`,
  );
  lines.push(
    "- Commitments are bills and regular payments; everything else is flexible, sorted into the first matching group.",
  );
  lines.push("");

  lines.push("## Headline");
  lines.push("");
  lines.push(`- Total spent: ${gbp(headline.totalSpent)}`);
  lines.push(
    `- Average per full month: ${
      headline.averagePerFullMonth === null
        ? "n/a (no full months)"
        : `${gbp(headline.averagePerFullMonth)} over ${headline.fullMonths} full months`
    }`,
  );
  lines.push(`- Net into savings pots: ${gbp(headline.netIntoPots)}`);
  if (headline.change) {
    const what =
      headline.change.kind === "average"
        ? "Monthly average vs the previous period of the same length"
        : "Spending so far this month vs the same days last month";
    lines.push(
      `- ${what}: ${gbp(headline.change.current)} vs ${gbp(headline.change.previous)} (${pct(headline.change.pct)})`,
    );
  }
  lines.push("");

  lines.push("## By month");
  lines.push("");
  lines.push(
    table(
      ["Month", ...accounts.map((account) => account.name), "Total", "Commitments", "Flexible"],
      dashboard.monthly.map((month) => [
        `${month.month}${month.partial ? " (partial)" : ""}`,
        ...accounts.map((account) => pounds(month.byAccount[account.id] ?? 0)),
        pounds(month.total),
        pounds(month.commitments),
        pounds(month.flexible),
      ]),
    ),
  );
  lines.push("");

  lines.push("## Commitments and flexible groups");
  lines.push("");
  lines.push(
    table(
      ["Group", "Kind", "Total", "Payments"],
      input.buckets.map((bucket) => [
        bucket.label,
        bucket.bucket === "commitment" ? "Commitment" : "Flexible",
        pounds(bucket.total),
        String(bucket.count),
      ]),
    ),
  );
  lines.push("");

  if (dashboard.trends.length > 0) {
    lines.push("## Flexible trends (average per month, last 3 full months vs the 3 before)");
    lines.push("");
    lines.push(
      table(
        ["Group", "Recent", "Before", "Change"],
        dashboard.trends.map((trend) => [
          trend.name,
          pounds(trend.recentAverage),
          pounds(trend.priorAverage),
          pct(trend.pct),
        ]),
      ),
    );
    lines.push("");
  }

  lines.push("## Monzo categories");
  lines.push("");
  lines.push(
    table(
      ["Category", "Total", "Payments"],
      dashboard.categories.map((category) => [
        category.category,
        pounds(category.total),
        String(category.count),
      ]),
    ),
  );
  lines.push("");

  if (dashboard.watch.length > 0) {
    lines.push("## Watch list");
    lines.push("");
    lines.push(
      table(
        ["Item", "Total", "Payments"],
        dashboard.watch.map((item) => [item.name, pounds(item.total), String(item.count)]),
      ),
    );
    lines.push("");
  }

  if (options.includePayees && dashboard.topPayees.length > 0) {
    lines.push("## Top payees");
    lines.push("");
    lines.push(
      table(
        ["Payee", "Total", "Payments"],
        dashboard.topPayees.map((payee) => [payee.payee, pounds(payee.total), String(payee.count)]),
      ),
    );
    lines.push("");
  }

  return lines.join("\n");
}

/** Spreadsheet apps run cells starting with these as formulas. */
const FORMULA_START = /^[=+\-@\t\r]/;

function csvField(value: string | number) {
  if (typeof value === "number") return String(value);
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Long format, one row per figure: easy to filter, pivot or paste. */
export function toCsv(input: ExportInput, options: Pick<ExportOptions, "includePayees">) {
  const { dashboard } = input;
  const accounts = accountNames(input);
  const rows: Array<Array<string | number>> = [
    ["section", "name", "month", "amount_gbp", "payments", "note"],
  ];
  const add = (
    section: string,
    name: string,
    month: string,
    pence: number | null,
    payments: number | "",
    note = "",
  ) => rows.push([section, name, month, pence === null ? "" : pounds(pence), payments, note]);

  const { headline } = dashboard;
  add("headline", "Total spent", "", headline.totalSpent, "");
  add(
    "headline",
    "Average per full month",
    "",
    headline.averagePerFullMonth,
    "",
    `${headline.fullMonths} full months`,
  );
  add("headline", "Net into savings pots", "", headline.netIntoPots, "");

  for (const month of dashboard.monthly) {
    const note = month.partial ? "partial" : "";
    for (const account of accounts) {
      add(
        "month_by_account",
        account.name,
        month.month,
        month.byAccount[account.id] ?? 0,
        "",
        note,
      );
    }
    add("month", "Commitments", month.month, month.commitments, "", note);
    add("month", "Flexible", month.month, month.flexible, "", note);
    add("month", "Total", month.month, month.total, "", note);
  }
  for (const bucket of input.buckets) {
    add(bucket.bucket, bucket.label, "", bucket.total, bucket.count);
  }
  for (const category of dashboard.categories) {
    add("category", category.category, "", category.total, category.count);
  }
  for (const item of dashboard.watch) add("watch", item.name, "", item.total, item.count);
  if (options.includePayees) {
    for (const payee of dashboard.topPayees)
      add("payee", payee.payee, "", payee.total, payee.count);
  }

  return `${rows.map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
}
