/**
 * Household spending calculations. Pure functions over plain rows, so every
 * definition here is unit-tested and the same in every view.
 *
 * Definitions (agreed before Ledger was built):
 * - Spending: amount < 0, excluding Type "Pot transfer" and Categories
 *   "Transfers" and "Income". Reported as a positive number.
 * - Net into savings pots: minus the sum of all "Pot transfer" amounts.
 * - Full months: the latest month is partial if the latest transaction is
 *   before the 25th; each account's first month is partial too.
 */

import {
  addMonths,
  dayOf,
  daysInMonth,
  type MonthKey,
  monthCount,
  monthOf,
  monthsBetween,
} from "~/lib/months";
import { type Classification, classify, OTHER_FLEXIBLE, type RuleSet } from "~/services/rules";

export type EngineTransaction = {
  id: string;
  accountId: string;
  /** UK calendar date `YYYY-MM-DD`. */
  localDate: string;
  type: string;
  category: string;
  amountPence: number;
  payee: string;
};

export const EXCLUDED_TYPES = new Set(["Pot transfer"]);
export const EXCLUDED_CATEGORIES = new Set(["Transfers", "Income"]);
export const PARTIAL_MONTH_CUTOFF_DAY = 25;
export const TOP_PAYEES = 15;
export const TREND_MONTHS = 3;

export function isSpending(tx: Pick<EngineTransaction, "amountPence" | "type" | "category">) {
  return (
    tx.amountPence < 0 && !EXCLUDED_TYPES.has(tx.type) && !EXCLUDED_CATEGORIES.has(tx.category)
  );
}

/** Why a row is not counted as spending, or null when it is. */
export function spendingExclusion(
  tx: Pick<EngineTransaction, "amountPence" | "type" | "category">,
): string | null {
  if (tx.amountPence >= 0) return "Money in";
  if (EXCLUDED_TYPES.has(tx.type)) return tx.type;
  if (EXCLUDED_CATEGORIES.has(tx.category)) return tx.category;
  return null;
}

export function isPotTransfer(tx: Pick<EngineTransaction, "type">) {
  return tx.type === "Pot transfer";
}

/** Data extent for the selected accounts, over all time (not just the range). */
export type DataBounds = {
  /** First month with data, per selected account. */
  firstMonthByAccount: Record<string, MonthKey>;
  /** Latest transaction date across the selected accounts. */
  latestDate: string | null;
};

/**
 * Smallest of some `YYYY-MM` (or `YYYY-MM-DD`) keys, compared as strings. Not
 * `Math.min`: that coerces strings to numbers and would give `NaN`.
 */
function earliestKey<T extends string>(keys: T[]): T {
  let earliest = keys[0] as T;
  for (const key of keys) if (key < earliest) earliest = key;
  return earliest;
}

export function isFullMonth(month: MonthKey, bounds: DataBounds) {
  if (!bounds.latestDate) return false;
  const firstMonths = Object.values(bounds.firstMonthByAccount);
  if (firstMonths.length === 0) return false;
  const earliest = earliestKey(firstMonths);
  const latestMonth = monthOf(bounds.latestDate);

  if (month < earliest || month > latestMonth) return false;
  if (firstMonths.includes(month)) return false;
  if (month === latestMonth && dayOf(bounds.latestDate) < PARTIAL_MONTH_CUTOFF_DAY) return false;
  return true;
}

export type RangePreset = "this-month" | "3m" | "ytd" | "12m" | "all";

export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: "this-month", label: "This month" },
  { value: "3m", label: "Last 3 months" },
  { value: "ytd", label: "Year to date" },
  { value: "12m", label: "Last 12 months" },
  { value: "all", label: "All time" },
];

export function isRangePreset(value: string | null): value is RangePreset {
  return RANGE_PRESETS.some((preset) => preset.value === value);
}

export type MonthRange = { preset: RangePreset; from: MonthKey; to: MonthKey };

/** Calendar-month ranges ending with the current month. */
export function resolveRange(preset: RangePreset, today: string, bounds: DataBounds): MonthRange {
  const current = monthOf(today);
  switch (preset) {
    case "this-month":
      return { preset, from: current, to: current };
    case "3m":
      return { preset, from: addMonths(current, -2), to: current };
    case "ytd":
      return { preset, from: `${current.slice(0, 4)}-01`, to: current };
    case "12m":
      return { preset, from: addMonths(current, -11), to: current };
    case "all": {
      const firstMonths = Object.values(bounds.firstMonthByAccount);
      const from = firstMonths.length ? earliestKey(firstMonths) : current;
      return { preset, from, to: current };
    }
  }
}

/** The same number of months immediately before the range. None for "All time". */
export function previousRange(range: MonthRange): { from: MonthKey; to: MonthKey } | null {
  if (range.preset === "all") return null;
  const length = monthCount(range.from, range.to);
  return { from: addMonths(range.from, -length), to: addMonths(range.from, -1) };
}

/** Latest full month on or before `month`, used to anchor the trend cards. */
export function lastFullMonthOnOrBefore(month: MonthKey, bounds: DataBounds) {
  let candidate = month;
  for (let i = 0; i < 3; i += 1) {
    if (isFullMonth(candidate, bounds)) return candidate;
    candidate = addMonths(candidate, -1);
  }
  return candidate;
}

/** Earliest date the dashboard needs rows from for this range. */
export function requiredWindowStart(range: MonthRange, bounds: DataBounds): MonthKey {
  const previous = previousRange(range);
  const trendStart = addMonths(lastFullMonthOnOrBefore(range.to, bounds), -(TREND_MONTHS * 2 - 1));
  const candidates = [range.from, trendStart, previous?.from ?? range.from];
  return earliestKey(candidates);
}

export type Change = {
  kind: "average" | "to-date";
  current: number;
  previous: number;
  /** Percent change; null when the previous value is zero. */
  pct: number | null;
};

export type DashboardData = {
  range: MonthRange;
  headline: {
    totalSpent: number;
    averagePerFullMonth: number | null;
    fullMonths: number;
    netIntoPots: number;
    change: Change | null;
  };
  monthly: {
    month: MonthKey;
    partial: boolean;
    byAccount: Record<string, number>;
    total: number;
    commitments: number;
    flexible: number;
  }[];
  trends: {
    name: string;
    ruleId: string | null;
    recentAverage: number;
    priorAverage: number;
    pct: number | null;
    series: { month: MonthKey; total: number }[];
  }[];
  categories: { category: string; total: number; count: number }[];
  watch: { id: string; name: string; total: number; count: number }[];
  topPayees: { payee: string; total: number; count: number }[];
};

function pctChange(current: number, previous: number) {
  return previous === 0 ? null : ((current - previous) / previous) * 100;
}

function inMonths(tx: EngineTransaction, from: MonthKey, to: MonthKey) {
  const month = monthOf(tx.localDate);
  return month >= from && month <= to;
}

export function buildDashboard(input: {
  transactions: EngineTransaction[];
  rules: RuleSet;
  range: MonthRange;
  bounds: DataBounds;
  accountIds: string[];
  today: string;
}): DashboardData {
  const { transactions, rules, range, bounds, accountIds, today } = input;

  const spending: (EngineTransaction & { spend: number; classification: Classification })[] = [];
  let netIntoPots = 0;
  for (const tx of transactions) {
    if (isPotTransfer(tx) && inMonths(tx, range.from, range.to)) netIntoPots -= tx.amountPence;
    if (!isSpending(tx)) continue;
    spending.push({
      ...tx,
      spend: -tx.amountPence,
      classification: classify(rules, { category: tx.category, payee: tx.payee }),
    });
  }

  const spendByMonth = new Map<MonthKey, number>();
  for (const tx of spending) {
    const month = monthOf(tx.localDate);
    spendByMonth.set(month, (spendByMonth.get(month) ?? 0) + tx.spend);
  }

  // Monthly breakdown for the selected range.
  const months = monthsBetween(range.from, range.to);
  const monthly = months.map((month) => ({
    month,
    partial: !isFullMonth(month, bounds),
    byAccount: Object.fromEntries(accountIds.map((id) => [id, 0])) as Record<string, number>,
    total: 0,
    commitments: 0,
    flexible: 0,
  }));
  const monthIndex = new Map(months.map((month, index) => [month, index]));

  const inRange = spending.filter((tx) => inMonths(tx, range.from, range.to));
  for (const tx of inRange) {
    const row = monthly[monthIndex.get(monthOf(tx.localDate)) ?? -1];
    if (!row) continue;
    row.byAccount[tx.accountId] = (row.byAccount[tx.accountId] ?? 0) + tx.spend;
    row.total += tx.spend;
    if (tx.classification.bucket === "commitment") row.commitments += tx.spend;
    else row.flexible += tx.spend;
  }

  // Headline figures.
  const totalSpent = monthly.reduce((sum, row) => sum + row.total, 0);
  const full = monthly.filter((row) => !row.partial);
  const averagePerFullMonth =
    full.length > 0 ? full.reduce((sum, row) => sum + row.total, 0) / full.length : null;

  let change: Change | null = null;
  const previous = previousRange(range);
  if (range.preset === "this-month") {
    // No full month to average: compare spending so far with the same days last month.
    const lastMonth = addMonths(range.to, -1);
    const cutoff = Math.min(dayOf(today), daysInMonth(lastMonth));
    const sumUpTo = (month: MonthKey, day: number) =>
      spending
        .filter((tx) => monthOf(tx.localDate) === month && dayOf(tx.localDate) <= day)
        .reduce((sum, tx) => sum + tx.spend, 0);
    const current = sumUpTo(range.to, dayOf(today));
    const before = sumUpTo(lastMonth, cutoff);
    change = { kind: "to-date", current, previous: before, pct: pctChange(current, before) };
  } else if (previous && averagePerFullMonth !== null) {
    const previousFull = monthsBetween(previous.from, previous.to).filter((month) =>
      isFullMonth(month, bounds),
    );
    if (previousFull.length > 0) {
      const before =
        previousFull.reduce((sum, month) => sum + (spendByMonth.get(month) ?? 0), 0) /
        previousFull.length;
      change = {
        kind: "average",
        current: averagePerFullMonth,
        previous: before,
        pct: pctChange(averagePerFullMonth, before),
      };
    }
  }

  // Flexible-spend trend cards: last 3 full months vs the 3 before.
  const anchor = lastFullMonthOnOrBefore(range.to, bounds);
  const seriesMonths = monthsBetween(addMonths(anchor, -(TREND_MONTHS * 2 - 1)), anchor);
  const recentMonths = seriesMonths.slice(TREND_MONTHS);
  const priorMonths = seriesMonths.slice(0, TREND_MONTHS);
  const groupNames = [
    ...rules.groups.map((rule) => ({ name: rule.name, ruleId: rule.id })),
    {
      name: OTHER_FLEXIBLE,
      ruleId: null,
    },
  ];
  const groupMonthTotals = new Map<string | null, Map<MonthKey, number>>(
    groupNames.map((group) => [group.ruleId, new Map()]),
  );
  for (const tx of spending) {
    if (tx.classification.bucket !== "flexible") continue;
    const totals = groupMonthTotals.get(tx.classification.ruleId);
    if (!totals) continue;
    const month = monthOf(tx.localDate);
    totals.set(month, (totals.get(month) ?? 0) + tx.spend);
  }
  const averageOver = (totals: Map<MonthKey, number>, window: MonthKey[]) => {
    const usable = window.filter((month) => isFullMonth(month, bounds));
    if (usable.length === 0) return 0;
    return usable.reduce((sum, month) => sum + (totals.get(month) ?? 0), 0) / usable.length;
  };
  const trends = groupNames.map((group) => {
    const totals = groupMonthTotals.get(group.ruleId) ?? new Map<MonthKey, number>();
    const recentAverage = averageOver(totals, recentMonths);
    const priorAverage = averageOver(totals, priorMonths);
    return {
      name: group.name,
      ruleId: group.ruleId,
      recentAverage,
      priorAverage,
      pct: pctChange(recentAverage, priorAverage),
      series: seriesMonths.map((month) => ({ month, total: totals.get(month) ?? 0 })),
    };
  });

  // Categories, watch list and payees over the range.
  const categoryTotals = new Map<string, { total: number; count: number }>();
  const payeeTotals = new Map<string, { total: number; count: number }>();
  const watchTotals = new Map<string, { total: number; count: number }>(
    rules.watch.map((rule) => [rule.id, { total: 0, count: 0 }]),
  );
  for (const tx of inRange) {
    const category = categoryTotals.get(tx.category) ?? { total: 0, count: 0 };
    category.total += tx.spend;
    category.count += 1;
    categoryTotals.set(tx.category, category);

    const payee = payeeTotals.get(tx.payee) ?? { total: 0, count: 0 };
    payee.total += tx.spend;
    payee.count += 1;
    payeeTotals.set(tx.payee, payee);

    for (const id of tx.classification.watchIds) {
      const watch = watchTotals.get(id);
      if (!watch) continue;
      watch.total += tx.spend;
      watch.count += 1;
    }
  }

  return {
    range,
    headline: { totalSpent, averagePerFullMonth, fullMonths: full.length, netIntoPots, change },
    monthly,
    trends,
    categories: [...categoryTotals]
      .map(([category, value]) => ({ category, ...value }))
      .sort((a, b) => b.total - a.total),
    watch: rules.watch.map((rule) => ({
      id: rule.id,
      name: rule.name,
      ...(watchTotals.get(rule.id) ?? { total: 0, count: 0 }),
    })),
    topPayees: [...payeeTotals]
      .map(([payee, value]) => ({ payee, ...value }))
      .sort((a, b) => b.total - a.total)
      .slice(0, TOP_PAYEES),
  };
}
