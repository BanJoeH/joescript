/**
 * The ⌘K index: pages, rules, categories and payees, and how a query ranks
 * them. Pure, so the server builds the index once and the browser filters it
 * as you type.
 */

import { RULE_KIND_LABELS } from "~/services/rule-form";
import type { RuleDefinition } from "~/services/rules";
import type { EngineTransaction } from "~/services/spending.engine";

export type SearchKind = "page" | "rule" | "category" | "payee";

export type SearchEntry = {
  kind: SearchKind;
  label: string;
  detail: string;
  to: string;
};

export const SEARCH_GROUPS: { kind: SearchKind; title: string; limit: number }[] = [
  { kind: "page", title: "Go to", limit: 8 },
  { kind: "rule", title: "Rules", limit: 6 },
  { kind: "category", title: "Categories", limit: 4 },
  { kind: "payee", title: "Payees", limit: 8 },
];

/** Payees kept in the index: plenty for one household's last year. */
export const MAX_PAYEES = 500;

export const PAGES: SearchEntry[] = [
  { kind: "page", label: "Dashboard", detail: "", to: "/" },
  { kind: "page", label: "Transactions", detail: "", to: "/transactions" },
  { kind: "page", label: "Recurring payments", detail: "", to: "/recurring" },
  { kind: "page", label: "Rules", detail: "", to: "/rules" },
  { kind: "page", label: "Settings", detail: "", to: "/settings" },
  { kind: "page", label: "Add a flexible group", detail: "New rule", to: "/rules/new?kind=group" },
  { kind: "page", label: "Add a commitment", detail: "New rule", to: "/rules/new?kind=commitment" },
];

function formatSpend(pence: number) {
  return `£${Math.round(pence / 100).toLocaleString("en-GB")}`;
}

/** Everything searchable except pages, from the last year of spending. */
export function buildSearchIndex(input: {
  rows: EngineTransaction[];
  rules: RuleDefinition[];
  categories: string[];
}): SearchEntry[] {
  const rules = input.rules.map((rule) => ({
    kind: "rule" as const,
    label: rule.name,
    detail: RULE_KIND_LABELS[rule.kind].singular + (rule.enabled ? "" : " · off"),
    to: `/rules/${encodeURIComponent(rule.id)}`,
  }));
  const categories = input.categories.map((category) => ({
    kind: "category" as const,
    label: category,
    detail: "Category",
    to: `/transactions?${new URLSearchParams({ range: "12m", category })}`,
  }));

  const payees = new Map<string, { label: string; count: number; spend: number }>();
  for (const row of input.rows) {
    const label = row.payee.trim();
    if (!label) continue;
    const key = label.toLowerCase();
    const entry = payees.get(key) ?? { label, count: 0, spend: 0 };
    entry.count += 1;
    entry.spend -= row.amountPence;
    payees.set(key, entry);
  }
  const topPayees = [...payees.values()]
    .sort((a, b) => b.spend - a.spend || a.label.localeCompare(b.label))
    .slice(0, MAX_PAYEES)
    .map((payee) => ({
      kind: "payee" as const,
      label: payee.label,
      detail: `${formatSpend(payee.spend)} · ${payee.count} payment${payee.count === 1 ? "" : "s"} this year`,
      to: `/transactions?${new URLSearchParams({ range: "12m", q: payee.label })}`,
    }));

  return [...rules, ...categories, ...topPayees];
}

/** 0 for a prefix match, 1 for a word start, 2 anywhere; null for no match. */
export function matchScore(label: string, query: string) {
  const haystack = label.toLowerCase();
  const needle = query.trim().toLowerCase();
  if (!needle) return 2;
  if (haystack.startsWith(needle)) return 0;
  const at = haystack.indexOf(needle);
  if (at < 0) return null;
  return /[\s&'(./-]/.test(haystack[at - 1] ?? "") ? 1 : 2;
}

/**
 * Matches grouped for display, best first within each group and otherwise in
 * index order (payees by spend). An empty query offers pages and top payees.
 */
export function searchEntries(entries: SearchEntry[], query: string) {
  const blank = query.trim() === "";
  return SEARCH_GROUPS.map((group) => {
    if (blank && (group.kind === "rule" || group.kind === "category")) {
      return { ...group, entries: [] as SearchEntry[] };
    }
    const scored = entries
      .map((entry, index) => ({ entry, index, score: matchScore(entry.label, query) }))
      .filter((item) => item.entry.kind === group.kind && item.score !== null)
      .sort((a, b) => (a.score as number) - (b.score as number) || a.index - b.index);
    const limit = blank && group.kind === "payee" ? 5 : group.limit;
    return { ...group, entries: scored.slice(0, limit).map((item) => item.entry) };
  }).filter((group) => group.entries.length > 0);
}
