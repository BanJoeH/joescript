/**
 * Finds recurring payments (subscriptions, direct debits, standing orders) in
 * spending history, with yearly cost and price changes. Pure and heuristic:
 * the thresholds below are deliberately conservative, so a weekly shop with
 * varying totals is not mistaken for a subscription.
 */

import { addMonths, monthOf } from "~/lib/months";
import { classify, type RuleSet } from "~/services/rules";
import { type EngineTransaction, isSpending } from "~/services/spending.engine";

export type Cadence = "weekly" | "monthly" | "quarterly" | "yearly";

type CadenceSpec = {
  cadence: Cadence;
  days: number;
  tolerance: number;
  perYear: number;
  minCount: number;
};

export const CADENCES: CadenceSpec[] = [
  { cadence: "weekly", days: 7, tolerance: 1, perYear: 52, minCount: 4 },
  { cadence: "monthly", days: 30.44, tolerance: 4, perYear: 12, minCount: 3 },
  { cadence: "quarterly", days: 91.31, tolerance: 10, perYear: 4, minCount: 3 },
  { cadence: "yearly", days: 365.25, tolerance: 20, perYear: 1, minCount: 2 },
];

/** Share of gaps that must fit the cadence, and of amounts that must be steady. */
export const REGULARITY = 0.75;
/** Amounts within this share (or £1) of the median count as the same price. */
export const AMOUNT_TOLERANCE = 0.1;
/** Payments needed before one exact amount at a payee counts as its own subscription. */
export const SPLIT_MIN_COUNT = 4;
/** Share of a payee's payments those per-amount series must cover. */
export const SPLIT_MIN_SHARE = 0.5;
/** A price change smaller than this is ignored (rounding, FX). */
export const PRICE_CHANGE_MIN = 0.02;

export type PriceChange = { from: number; to: number; since: string };

export type RecurringPayment = {
  key: string;
  payee: string;
  cadence: Cadence;
  /** Latest amount, in pence. */
  amount: number;
  /** True when amounts vary (e.g. a variable direct debit); yearly cost is then an estimate. */
  variable: boolean;
  yearlyCost: number;
  count: number;
  firstDate: string;
  lastDate: string;
  /** Expected next payment, `YYYY-MM-DD`. */
  nextDate: string;
  status: "active" | "stopped";
  priceChange: PriceChange | null;
  category: string;
  bucket: "commitment" | "flexible";
  label: string;
  accountIds: string[];
};

const DAY_MS = 86_400_000;

function dayNumber(date: string) {
  return (
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) /
    DAY_MS
  );
}

function addDays(date: string, days: number) {
  return new Date((dayNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);
}

/** Same day of month, `months` later, clamped to the month's length. */
function addMonthsToDate(date: string, months: number) {
  const month = addMonths(monthOf(date), months);
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const day = Math.min(Number(date.slice(8, 10)), last);
  return `${month}-${String(day).padStart(2, "0")}`;
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[middle] as number)
    : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}

function sameAmount(a: number, b: number) {
  return Math.abs(a - b) <= Math.max(100, Math.abs(b) * AMOUNT_TOLERANCE);
}

export function normalisePayee(payee: string) {
  return payee.trim().replace(/\s+/g, " ").toLowerCase();
}

type Row = EngineTransaction & { spend: number };

function fitCadence(rows: Row[]): CadenceSpec | null {
  const dates = [...new Set(rows.map((row) => row.localDate))];
  // Several payments on one day means purchases, not one subscription.
  if (dates.length !== rows.length) return null;
  const gaps = dates
    .slice(1)
    .map((date, index) => dayNumber(date) - dayNumber(dates[index] as string));
  if (gaps.length === 0) return null;
  const typical = median(gaps);

  for (const spec of CADENCES) {
    if (rows.length < spec.minCount) continue;
    if (Math.abs(typical - spec.days) > spec.tolerance) continue;
    // A skipped payment (a gap of two periods) still fits.
    const fitting = gaps.filter((gap) =>
      [1, 2].some((periods) => Math.abs(gap - spec.days * periods) <= spec.tolerance * periods),
    );
    if (fitting.length / gaps.length >= REGULARITY) return spec;
  }
  return null;
}

function steadyAmounts(rows: Row[]) {
  // Compare each payment with the one before, so a single price change is one break.
  const recent = rows.slice(-12);
  const pairs = recent
    .slice(1)
    .map((row, index) => sameAmount(row.spend, (recent[index] as Row).spend));
  return pairs.filter(Boolean).length / pairs.length >= REGULARITY;
}

function priceChangeOf(rows: Row[]): PriceChange | null {
  const latest = (rows.at(-1) as Row).spend;
  let index = rows.length - 1;
  while (index > 0 && Math.abs((rows[index - 1] as Row).spend - latest) < 1) index -= 1;
  if (index === 0) return null;
  const before = rows.slice(0, index);
  const from = (before.at(-1) as Row).spend;
  // Need a settled old price: the two payments before the change agree.
  if (before.length < 2 || Math.abs((before.at(-2) as Row).spend - from) >= 1) return null;
  if (Math.abs(latest - from) < Math.max(10, from * PRICE_CHANGE_MIN)) return null;
  return { from, to: latest, since: (rows[index] as Row).localDate };
}

function describe(
  rows: Row[],
  spec: CadenceSpec,
  key: string,
  today: string,
  rules: RuleSet | null,
): RecurringPayment {
  const last = rows.at(-1) as Row;
  // Variable means erratic (e.g. an energy direct debit), not one price change.
  const variable = !steadyAmounts(rows);
  const recent = rows.slice(-3).map((row) => row.spend);
  const unit = variable
    ? Math.round(recent.reduce((sum, amount) => sum + amount, 0) / recent.length)
    : last.spend;
  const nextDate =
    spec.cadence === "weekly"
      ? addDays(last.localDate, 7)
      : addMonthsToDate(
          last.localDate,
          spec.cadence === "monthly" ? 1 : spec.cadence === "quarterly" ? 3 : 12,
        );
  const overdueBy = dayNumber(today) - dayNumber(nextDate);
  const classification = rules ? classify(rules, last) : null;

  return {
    key,
    payee: last.payee,
    cadence: spec.cadence,
    amount: last.spend,
    variable,
    yearlyCost: unit * spec.perYear,
    count: rows.length,
    firstDate: (rows[0] as Row).localDate,
    lastDate: last.localDate,
    nextDate,
    status: overdueBy > Math.max(spec.tolerance * 2, spec.days * 0.5) ? "stopped" : "active",
    priceChange: priceChangeOf(rows),
    category: last.category,
    bucket: classification?.bucket ?? "flexible",
    label: classification?.label ?? "",
    accountIds: [...new Set(rows.map((row) => row.accountId))].sort(),
  };
}

/**
 * Recurring payments in `transactions` (best given 13+ months of history),
 * most expensive first. A payee whose payments are not regular as a whole is
 * also tried per exact amount, which separates two subscriptions billed by
 * the same company.
 */
export function detectRecurring(
  transactions: EngineTransaction[],
  today: string,
  rules: RuleSet | null = null,
): RecurringPayment[] {
  const byPayee = new Map<string, Row[]>();
  for (const tx of transactions) {
    if (!isSpending(tx) || tx.localDate > today) continue;
    const key = normalisePayee(tx.payee);
    if (!key) continue;
    byPayee.set(key, [...(byPayee.get(key) ?? []), { ...tx, spend: -tx.amountPence }]);
  }

  const found: RecurringPayment[] = [];
  for (const [payeeKey, unsorted] of byPayee) {
    const rows = unsorted.sort(
      (a, b) => a.localDate.localeCompare(b.localDate) || a.id.localeCompare(b.id),
    );
    const whole = fitCadence(rows);
    if (whole && (steadyAmounts(rows) || rows.every((row) => row.type === "Direct Debit"))) {
      found.push(describe(rows, whole, payeeKey, today, rules));
      continue;
    }
    const byAmount = new Map<number, Row[]>();
    for (const row of rows) byAmount.set(row.spend, [...(byAmount.get(row.spend) ?? []), row]);
    const series: RecurringPayment[] = [];
    for (const [amount, group] of byAmount) {
      // Stricter than a whole payee: a few repeats of one price at a busy payee is chance.
      if (group.length < SPLIT_MIN_COUNT) continue;
      const spec = fitCadence(group);
      if (spec && spec.cadence !== "yearly") {
        series.push(describe(group, spec, `${payeeKey}#${amount}`, today, rules));
      }
    }
    // Two subscriptions from one company make up most of its payments; a cafe's
    // coincidences do not.
    const covered = series.reduce((sum, payment) => sum + payment.count, 0);
    if (covered >= rows.length * SPLIT_MIN_SHARE) found.push(...series);
  }

  return found.sort((a, b) => b.yearlyCost - a.yearlyCost || a.payee.localeCompare(b.payee));
}

/** Yearly effect of a price change. */
export function yearlyChange(payment: RecurringPayment) {
  if (!payment.priceChange) return 0;
  const spec = CADENCES.find((entry) => entry.cadence === payment.cadence) as CadenceSpec;
  return (payment.priceChange.to - payment.priceChange.from) * spec.perYear;
}
