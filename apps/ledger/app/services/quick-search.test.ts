import { describe, expect, it } from "vitest";

import {
  buildSearchIndex,
  matchScore,
  PAGES,
  type SearchEntry,
  searchEntries,
} from "~/services/quick-search";
import type { RuleDefinition } from "~/services/rules";
import type { EngineTransaction } from "~/services/spending.engine";

let n = 0;
function tx(payee: string, pounds: number): EngineTransaction {
  n += 1;
  return {
    id: `tx_${n}`,
    accountId: "joint",
    localDate: "2026-11-01",
    type: "Card payment",
    category: "Groceries",
    amountPence: -pounds * 100,
    payee,
  };
}

const rule: RuleDefinition = {
  id: "seed group/food",
  kind: "group",
  name: "Groceries",
  sortOrder: 0,
  enabled: false,
  categories: ["Groceries"],
  pattern: null,
  excludePattern: null,
  caseInsensitive: true,
  monthlyTargetPence: null,
};

const index: SearchEntry[] = [
  ...PAGES,
  ...buildSearchIndex({
    rows: [
      tx("Tesco", 80),
      tx("tesco ", 20),
      tx("Sainsbury's", 200),
      tx("  ", 5),
      tx("M&S Food", 9),
    ],
    rules: [rule],
    categories: ["Eating out", "Groceries"],
  }),
];

describe("buildSearchIndex", () => {
  it("merges payees case-insensitively, ranks them by spend and links to transactions", () => {
    const payees = index.filter((entry) => entry.kind === "payee");
    expect(payees.map((entry) => entry.label)).toEqual(["Sainsbury's", "Tesco", "M&S Food"]);
    expect(payees[1]).toEqual({
      kind: "payee",
      label: "Tesco",
      detail: "£100 · 2 payments this year",
      to: "/transactions?range=12m&q=Tesco",
    });
  });

  it("links rules to their editor, encoded, and says when they are off", () => {
    expect(index.find((entry) => entry.kind === "rule")).toEqual({
      kind: "rule",
      label: "Groceries",
      detail: "Flexible group · off",
      to: "/rules/seed%20group%2Ffood",
    });
  });
});

describe("matchScore", () => {
  it("prefers a prefix, then a word start, then anywhere", () => {
    expect(matchScore("Tesco", "tes")).toBe(0);
    expect(matchScore("M&S Food", "food")).toBe(1);
    expect(matchScore("M&S Food", "s")).toBe(1);
    expect(matchScore("Sainsbury's", "bury")).toBe(2);
    expect(matchScore("Tesco", "aldi")).toBeNull();
  });
});

describe("searchEntries", () => {
  it("offers pages and the top payees for an empty query", () => {
    const groups = searchEntries(index, "");
    expect(groups.map((group) => group.kind)).toEqual(["page", "payee"]);
    expect(groups[1]?.entries).toHaveLength(3);
  });

  it("groups matches, best first", () => {
    const groups = searchEntries(index, "gro");
    expect(groups.map((group) => [group.kind, group.entries.map((entry) => entry.label)])).toEqual([
      ["page", ["Add a flexible group"]],
      ["rule", ["Groceries"]],
      ["category", ["Groceries"]],
    ]);
    expect(
      searchEntries(index, "s")
        .find((group) => group.kind === "payee")
        ?.entries.map((e) => e.label),
    ).toEqual(["Sainsbury's", "M&S Food", "Tesco"]);
  });
});
