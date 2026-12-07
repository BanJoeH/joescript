/**
 * "What would this rule match?" Pure, over already-loaded spending rows, so
 * the rules page can show counts and the editor can preview unsaved changes.
 */

import {
  buildRuleSet,
  classify,
  compileRules,
  OTHER_FLEXIBLE,
  type RuleDefinition,
  ruleMatches,
} from "~/services/rules";
import { type EngineTransaction, isSpending } from "~/services/spending.engine";

export type RuleStats = {
  /** Spending rows this rule matches on its own, ignoring rule order. */
  matched: number;
  /**
   * Rows the rule actually counts. For commitments and groups this is after
   * earlier rules have taken their share; for watch-list rules it equals matched.
   */
  counted: number;
  countedPence: number;
};

export type RuleOverview = {
  stats: Record<string, RuleStats>;
  otherFlexible: { counted: number; countedPence: number };
  spendingRows: number;
};

type Row = Pick<EngineTransaction, "amountPence" | "type" | "category" | "payee">;
type DatedRow = Row & Pick<EngineTransaction, "id" | "localDate">;

function emptyStats(): RuleStats {
  return { matched: 0, counted: 0, countedPence: 0 };
}

/** Match counts for every rule (disabled rules get standalone counts only). */
export function overviewRules(definitions: RuleDefinition[], rows: Row[]): RuleOverview {
  const ruleSet = buildRuleSet(definitions);
  const standalone = compileRules(definitions.map((rule) => ({ ...rule, enabled: true })));
  const stats: Record<string, RuleStats> = {};
  for (const rule of definitions) stats[rule.id] = emptyStats();
  const otherFlexible = { counted: 0, countedPence: 0 };
  let spendingRows = 0;

  for (const row of rows) {
    if (!isSpending(row)) continue;
    spendingRows += 1;
    const spent = -row.amountPence;
    for (const rule of standalone) {
      if (ruleMatches(rule, row)) (stats[rule.id] as RuleStats).matched += 1;
    }
    const result = classify(ruleSet, row);
    const owners = result.ruleId ? [result.ruleId, ...result.watchIds] : result.watchIds;
    for (const id of owners) {
      const entry = stats[id] as RuleStats;
      entry.counted += 1;
      entry.countedPence += spent;
    }
    if (!result.ruleId && result.label === OTHER_FLEXIBLE) {
      otherFlexible.counted += 1;
      otherFlexible.countedPence += spent;
    }
  }
  return { stats, otherFlexible, spendingRows };
}

export type RulePreview = RuleStats & {
  /** Top payees among the counted rows, most frequent first. */
  payees: Array<{ payee: string; count: number; pence: number }>;
  /** Where the counted rows would go without this rule (another rule or "Other flexible"). */
  takenFrom: Array<{ label: string; count: number }>;
  /** Rows this rule matches but an earlier rule already counts. */
  shadowedBy: Array<{ label: string; count: number }>;
  /** Those rows themselves, newest first, at most `PREVIEW_SHADOWED`. */
  shadowed: Array<{
    id: string;
    date: string;
    payee: string;
    pence: number;
    /** The rule that counts it. */
    ruleId: string;
    label: string;
  }>;
};

export const PREVIEW_PAYEES = 8;
export const PREVIEW_SHADOWED = 20;

function tally(map: Map<string, number>) {
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * Previews `candidate` (new or edited, saved or not) against the current
 * rules. The candidate replaces the rule with its id, or is added at the end
 * of its kind when its id is new.
 */
export function previewRule(
  definitions: RuleDefinition[],
  candidate: RuleDefinition,
  rows: DatedRow[],
): RulePreview {
  const others = definitions.filter((rule) => rule.id !== candidate.id);
  const withCandidate = [...others, { ...candidate, enabled: true }];
  const before = buildRuleSet(others);
  const after = buildRuleSet(withCandidate);
  const [compiled] = compileRules([{ ...candidate, enabled: true }]);
  const names = new Map(definitions.map((rule) => [rule.id, rule.name]));

  const result: RuleStats = emptyStats();
  const payees = new Map<string, { count: number; pence: number }>();
  const takenFrom = new Map<string, number>();
  const shadowedBy = new Map<string, number>();
  const shadowed: RulePreview["shadowed"] = [];

  for (const row of rows) {
    if (!isSpending(row) || !compiled || !ruleMatches(compiled, row)) continue;
    result.matched += 1;
    const now = classify(after, row);
    const counted =
      candidate.kind === "watch"
        ? now.watchIds.includes(candidate.id)
        : now.ruleId === candidate.id;

    if (!counted) {
      shadowedBy.set(now.label, (shadowedBy.get(now.label) ?? 0) + 1);
      // Watch-list rules always count, so only an earlier commitment or group gets here.
      if (now.ruleId) {
        shadowed.push({
          id: row.id,
          date: row.localDate,
          payee: row.payee,
          pence: -row.amountPence,
          ruleId: now.ruleId,
          label: now.label,
        });
      }
      continue;
    }
    result.counted += 1;
    result.countedPence += -row.amountPence;
    const payee = payees.get(row.payee) ?? { count: 0, pence: 0 };
    payee.count += 1;
    payee.pence += -row.amountPence;
    payees.set(row.payee, payee);

    if (candidate.kind !== "watch") {
      const was = classify(before, row);
      const wasLabel = was.ruleId ? (names.get(was.ruleId) ?? was.label) : OTHER_FLEXIBLE;
      takenFrom.set(wasLabel, (takenFrom.get(wasLabel) ?? 0) + 1);
    }
  }

  return {
    ...result,
    payees: [...payees.entries()]
      .map(([payee, value]) => ({ payee, ...value }))
      .sort((a, b) => b.count - a.count || b.pence - a.pence)
      .slice(0, PREVIEW_PAYEES),
    takenFrom: tally(takenFrom),
    shadowedBy: tally(shadowedBy),
    shadowed: shadowed
      .sort((a, b) => b.date.localeCompare(a.date) || b.pence - a.pence)
      .slice(0, PREVIEW_SHADOWED),
  };
}
