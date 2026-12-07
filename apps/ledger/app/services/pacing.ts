/**
 * This month's pace for each flexible group (and any targeted watch-list
 * item), against a target if one is set, otherwise against the usual month.
 * Needs no setup: "usual" comes from history, and so does the pace: what is
 * normally spent by this day, since weekly shops and early-month orders make
 * an even spread misleading. Pure, over both accounts' rows.
 */

import { addMonths, daysInMonth, type MonthKey, monthOf } from "~/lib/months";
import { buildRuleSet, classify, type RuleDefinition } from "~/services/rules";
import {
  type DataBounds,
  type EngineTransaction,
  isFullMonth,
  isSpending,
} from "~/services/spending.engine";

/** Within this share of the pace line still counts as on track. */
export const PACE_TOLERANCE = 0.1;
/** Full months looked back over for "usual". */
export const USUAL_LOOKBACK_MONTHS = 6;
/** Full months needed before "usual" means anything. */
export const USUAL_MIN_MONTHS = 3;
/** Groups usually under this (pence) are left off unless they have a target. */
export const USUAL_MIN_PENCE = 1000;
/** Suggested targets are this much below usual, rounded down to £5. */
export const SUGGESTED_CUT = 0.1;

export type PaceStatus = "on-track" | "ahead" | "over";

export type PaceItem = {
  id: string;
  name: string;
  kind: "group" | "watch";
  spent: number;
  /** The amount paced against: the target, else the usual month. */
  limit: number;
  limitSource: "target" | "usual";
  target: number | null;
  /** Median of recent full months; null without enough history. */
  usual: number | null;
  /**
   * Where spending would usually be by today: the limit scaled by the share
   * of a usual month normally spent by this day (an even spread without history).
   */
  expected: number;
  status: PaceStatus;
  /** Limit minus spent; negative when over. */
  remaining: number;
  /** Offered when there is no target yet. */
  suggestedTarget: number | null;
  lastMonth: { month: MonthKey; spent: number };
};

export type Pacing = {
  month: MonthKey;
  day: number;
  days: number;
  /** Full months behind "usual". */
  usualMonths: MonthKey[];
  items: PaceItem[];
};

export function paceStatus(spent: number, expected: number, limit: number): PaceStatus {
  if (spent > limit) return "over";
  if (spent > expected * (1 + PACE_TOLERANCE)) return "ahead";
  return "on-track";
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[middle] as number)
    : Math.round(((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2);
}

export function suggestTarget(usual: number) {
  const pounds = Math.floor((usual * (1 - SUGGESTED_CUT)) / 100 / 5) * 5;
  return pounds >= 5 ? pounds * 100 : null;
}

/** First month that `buildPacing` reads, for loading rows. */
export function pacingWindowStart(today: string) {
  return addMonths(monthOf(today), -USUAL_LOOKBACK_MONTHS);
}

export function buildPacing(input: {
  transactions: EngineTransaction[];
  definitions: RuleDefinition[];
  /** Bounds over both accounts, for telling full months from partial ones. */
  bounds: DataBounds;
  /** UK date `YYYY-MM-DD`. */
  today: string;
}): Pacing {
  const { definitions, bounds, today } = input;
  const month = monthOf(today);
  const previous = addMonths(month, -1);
  const day = Number(today.slice(8, 10));
  const days = daysInMonth(month);
  const usualMonths = Array.from({ length: USUAL_LOOKBACK_MONTHS }, (_, index) =>
    addMonths(month, -(index + 1)),
  )
    .filter((candidate) => isFullMonth(candidate, bounds))
    .reverse();
  const usualSet = new Set(usualMonths);

  // Spend per rule per month, and in usual months, spend up to the same point.
  const spend = new Map<string, Map<MonthKey, number>>();
  const spendByDay = new Map<string, Map<MonthKey, number>>();
  const cutOff = (m: MonthKey) => Math.round((day / days) * daysInMonth(m));
  const rules = buildRuleSet(definitions);
  for (const tx of input.transactions) {
    if (!isSpending(tx) || tx.localDate > today) continue;
    const txMonth = monthOf(tx.localDate);
    if (txMonth !== month && !usualSet.has(txMonth) && txMonth !== previous) continue;
    const result = classify(rules, tx);
    const owners = result.ruleId ? [result.ruleId, ...result.watchIds] : result.watchIds;
    const early = usualSet.has(txMonth) && Number(tx.localDate.slice(8, 10)) <= cutOff(txMonth);
    for (const id of owners) {
      const byMonth = spend.get(id) ?? new Map<MonthKey, number>();
      byMonth.set(txMonth, (byMonth.get(txMonth) ?? 0) - tx.amountPence);
      spend.set(id, byMonth);
      if (early) {
        const byDay = spendByDay.get(id) ?? new Map<MonthKey, number>();
        byDay.set(txMonth, (byDay.get(txMonth) ?? 0) - tx.amountPence);
        spendByDay.set(id, byDay);
      }
    }
  }

  const items: PaceItem[] = [];
  for (const rule of definitions) {
    if (!rule.enabled || rule.kind === "commitment") continue;
    const target =
      rule.monthlyTargetPence && rule.monthlyTargetPence > 0 ? rule.monthlyTargetPence : null;
    // Watch-list items overlap the groups, so they only appear once targeted.
    if (rule.kind === "watch" && target === null) continue;

    const byMonth = spend.get(rule.id);
    const usual =
      usualMonths.length >= USUAL_MIN_MONTHS
        ? median(usualMonths.map((m) => byMonth?.get(m) ?? 0))
        : null;
    if (target === null && (usual === null || usual < USUAL_MIN_PENCE)) continue;

    const limit = target ?? (usual as number);
    const spent = byMonth?.get(month) ?? 0;
    // Share of a month's spending that usually falls by today, across all the
    // usual months together: steadier than a median for lumpy groups.
    const total = usualMonths.reduce((sum, m) => sum + (byMonth?.get(m) ?? 0), 0);
    const byToday = usualMonths.reduce((sum, m) => sum + (spendByDay.get(rule.id)?.get(m) ?? 0), 0);
    const share = usual !== null && total > 0 ? Math.min(1, byToday / total) : day / days;
    const expected = Math.round(limit * share);
    items.push({
      id: rule.id,
      name: rule.name,
      kind: rule.kind === "watch" ? "watch" : "group",
      spent,
      limit,
      limitSource: target === null ? "usual" : "target",
      target,
      usual,
      expected,
      status: paceStatus(spent, expected, limit),
      remaining: limit - spent,
      suggestedTarget: target === null && usual !== null ? suggestTarget(usual) : null,
      lastMonth: { month: previous, spent: byMonth?.get(previous) ?? 0 },
    });
  }

  const order: Record<PaceStatus, number> = { over: 0, ahead: 1, "on-track": 2 };
  items.sort((a, b) => order[a.status] - order[b.status] || b.spent / b.limit - a.spent / a.limit);
  return { month, day, days, usualMonths, items };
}
