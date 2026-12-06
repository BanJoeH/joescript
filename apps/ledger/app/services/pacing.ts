/**
 * Monthly targets: how this month's spending is pacing against each target.
 * Pure, over both accounts' rows for this month and last.
 */

import { addMonths, daysInMonth, type MonthKey, monthOf } from "~/lib/months";
import { buildRuleSet, classify, type RuleDefinition } from "~/services/rules";
import { type EngineTransaction, isSpending } from "~/services/spending.engine";

/** Within this share of the pace line still counts as on track. */
export const PACE_TOLERANCE = 0.1;

export type PaceStatus = "on-track" | "ahead" | "over";

export type TargetPace = {
  id: string;
  name: string;
  kind: "group" | "watch";
  target: number;
  spent: number;
  /** Where spending would be today if it were spread evenly over the month. */
  expected: number;
  status: PaceStatus;
  /** Target minus spent; negative when over. */
  remaining: number;
  lastMonth: { month: MonthKey; spent: number };
};

export type Pacing = {
  month: MonthKey;
  day: number;
  days: number;
  targets: TargetPace[];
};

export function paceStatus(spent: number, expected: number, target: number): PaceStatus {
  if (spent > target) return "over";
  if (spent > expected * (1 + PACE_TOLERANCE)) return "ahead";
  return "on-track";
}

export function buildPacing(input: {
  transactions: EngineTransaction[];
  definitions: RuleDefinition[];
  /** UK date `YYYY-MM-DD`. */
  today: string;
}): Pacing {
  const month = monthOf(input.today);
  const previous = addMonths(month, -1);
  const day = Number(input.today.slice(8, 10));
  const days = daysInMonth(month);

  const targeted = input.definitions.filter(
    (rule) => rule.enabled && rule.kind !== "commitment" && (rule.monthlyTargetPence ?? 0) > 0,
  );
  const spentThis = new Map<string, number>();
  const spentLast = new Map<string, number>();

  if (targeted.length > 0) {
    const rules = buildRuleSet(input.definitions);
    for (const tx of input.transactions) {
      if (!isSpending(tx)) continue;
      const txMonth = monthOf(tx.localDate);
      const bucket = txMonth === month ? spentThis : txMonth === previous ? spentLast : null;
      if (!bucket || tx.localDate > input.today) continue;
      const result = classify(rules, tx);
      const owners = result.ruleId ? [result.ruleId, ...result.watchIds] : result.watchIds;
      for (const id of owners) bucket.set(id, (bucket.get(id) ?? 0) - tx.amountPence);
    }
  }

  const targets = targeted.map((rule): TargetPace => {
    const target = rule.monthlyTargetPence ?? 0;
    const spent = spentThis.get(rule.id) ?? 0;
    const expected = Math.round((target * day) / days);
    return {
      id: rule.id,
      name: rule.name,
      kind: rule.kind === "watch" ? "watch" : "group",
      target,
      spent,
      expected,
      status: paceStatus(spent, expected, target),
      remaining: target - spent,
      lastMonth: { month: previous, spent: spentLast.get(rule.id) ?? 0 },
    };
  });

  const order: Record<PaceStatus, number> = { over: 0, ahead: 1, "on-track": 2 };
  targets.sort(
    (a, b) => order[a.status] - order[b.status] || b.spent / b.target - a.spent / a.target,
  );
  return { month, day, days, targets };
}
