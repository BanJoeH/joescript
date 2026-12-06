import { describe, expect, it } from "vitest";

import { overviewRules, previewRule } from "~/services/rule-preview";
import type { RuleDefinition } from "~/services/rules";

function rule(overrides: Partial<RuleDefinition> & Pick<RuleDefinition, "id">): RuleDefinition {
  return {
    kind: "group",
    name: overrides.id,
    sortOrder: 0,
    enabled: true,
    categories: [],
    pattern: null,
    excludePattern: null,
    caseInsensitive: false,
    monthlyTargetPence: null,
    ...overrides,
  };
}

function row(payee: string, category: string, pounds: number, type = "Card payment") {
  return { payee, category, amountPence: -pounds * 100, type };
}

const definitions = [
  rule({ id: "bills", kind: "commitment", name: "Bills", categories: ["Bills"] }),
  rule({ id: "deliveroo", name: "Deliveroo", pattern: "Deliveroo", sortOrder: 0 }),
  rule({ id: "eating", name: "Eating out", categories: ["Eating out"], sortOrder: 1 }),
  rule({ id: "coffee", kind: "watch", name: "Coffee", categories: ["Coffee"] }),
  rule({ id: "off", name: "Disabled", categories: ["Shopping"], sortOrder: 2, enabled: false }),
];

const rows = [
  row("Deliveroo", "Eating out", 20),
  row("Deliveroo", "Eating out", 30),
  row("Pizza Place", "Eating out", 15),
  row("Octopus", "Bills", 80),
  row("Fred & Ginger", "Coffee", 3),
  row("John Lewis", "Shopping", 50),
  row("Pot", "Savings", 100, "Pot transfer"),
  { payee: "Refund", category: "Eating out", amountPence: 500, type: "Card payment" },
];

describe("overviewRules", () => {
  it("counts what each rule matches and what it actually claims", () => {
    const { stats, otherFlexible, spendingRows } = overviewRules(definitions, rows);
    expect(spendingRows).toBe(6);
    expect(stats.deliveroo).toEqual({ matched: 2, counted: 2, countedPence: 5000 });
    // Eating out matches three rows, but Deliveroo comes first and takes two.
    expect(stats.eating).toEqual({ matched: 3, counted: 1, countedPence: 1500 });
    expect(stats.bills?.counted).toBe(1);
    expect(stats.coffee).toEqual({ matched: 1, counted: 1, countedPence: 300 });
    // Disabled rules still show what they would match, but count nothing.
    expect(stats.off).toEqual({ matched: 1, counted: 0, countedPence: 0 });
    // Coffee (no group) and Shopping (rule disabled) fall to Other flexible.
    expect(otherFlexible).toEqual({ counted: 2, countedPence: 5300 });
  });
});

describe("previewRule", () => {
  it("shows which earlier rules shadow a new group added at the end", () => {
    const candidate = rule({
      id: "new",
      name: "Takeaway",
      pattern: "Pizza|Deliveroo",
      sortOrder: 9,
    });
    const preview = previewRule(definitions, candidate, rows);
    expect(preview).toMatchObject({ matched: 3, counted: 0, payees: [], takenFrom: [] });
    expect(preview.shadowedBy).toEqual([
      { label: "Deliveroo", count: 2 },
      { label: "Eating out", count: 1 },
    ]);
  });

  it("shows where a new group's rows come from when it goes first", () => {
    const candidate = rule({
      id: "new",
      name: "Takeaway",
      pattern: "Pizza|Deliveroo",
      sortOrder: -1,
    });
    const preview = previewRule(definitions, candidate, rows);
    expect(preview).toMatchObject({ matched: 3, counted: 3, countedPence: 6500, shadowedBy: [] });
    expect(preview.payees).toEqual([
      { payee: "Deliveroo", count: 2, pence: 5000 },
      { payee: "Pizza Place", count: 1, pence: 1500 },
    ]);
    expect(preview.takenFrom).toEqual([
      { label: "Deliveroo", count: 2 },
      { label: "Eating out", count: 1 },
    ]);
  });

  it("previews an edit in place, keeping the rule's position", () => {
    const edited = { ...(definitions[1] as RuleDefinition), pattern: "Deliveroo|Pizza" };
    const preview = previewRule(definitions, edited, rows);
    expect(preview.counted).toBe(3);
    expect(preview.takenFrom).toEqual([{ label: "Eating out", count: 3 }]);
    expect(preview.shadowedBy).toEqual([]);
  });

  it("lets watch-list rules overlap with everything", () => {
    const candidate = rule({
      id: "w",
      kind: "watch",
      name: "Deliveroo watch",
      pattern: "deliveroo",
      caseInsensitive: true,
    });
    const preview = previewRule(definitions, candidate, rows);
    expect(preview).toMatchObject({ matched: 2, counted: 2, countedPence: 5000, takenFrom: [] });
  });

  it("previews disabled rules as if they were on", () => {
    const preview = previewRule(definitions, definitions[4] as RuleDefinition, rows);
    expect(preview.counted).toBe(1);
    expect(preview.takenFrom).toEqual([{ label: "Other flexible", count: 1 }]);
  });
});
