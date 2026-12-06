import { describe, expect, it } from "vitest";

import { buildPacing, paceStatus } from "~/services/pacing";
import type { RuleDefinition } from "~/services/rules";
import type { EngineTransaction } from "~/services/spending.engine";

function rule(
  overrides: Partial<RuleDefinition> & Pick<RuleDefinition, "id" | "kind">,
): RuleDefinition {
  return {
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

let n = 0;
function tx(
  localDate: string,
  payee: string,
  category: string,
  pounds: number,
  type = "Card payment",
): EngineTransaction {
  n += 1;
  return {
    id: `tx_${n}`,
    accountId: "joint",
    localDate,
    type,
    category,
    amountPence: -pounds * 100,
    payee,
  };
}

const definitions = [
  rule({ id: "bills", kind: "commitment", categories: ["Bills"], monthlyTargetPence: 10000 }),
  rule({
    id: "takeaway",
    kind: "group",
    name: "Takeaway",
    pattern: "Deliveroo",
    monthlyTargetPence: 6000,
  }),
  rule({
    id: "eating",
    kind: "group",
    name: "Eating out",
    categories: ["Eating out"],
    sortOrder: 1,
    monthlyTargetPence: 30000,
  }),
  rule({ id: "food", kind: "group", name: "Groceries", categories: ["Groceries"], sortOrder: 2 }),
  rule({
    id: "coffee",
    kind: "watch",
    name: "Coffee",
    categories: ["Coffee"],
    monthlyTargetPence: 2000,
  }),
  rule({
    id: "off",
    kind: "group",
    name: "Off",
    categories: ["Shopping"],
    enabled: false,
    monthlyTargetPence: 100,
  }),
];

const transactions = [
  // Last month
  tx("2026-11-05", "Deliveroo", "Eating out", 40),
  tx("2026-11-20", "Pizza Place", "Eating out", 25),
  // This month, up to the 10th of 31 days
  tx("2026-12-02", "Deliveroo", "Eating out", 35),
  tx("2026-12-08", "Deliveroo", "Eating out", 30),
  tx("2026-12-03", "Pizza Place", "Eating out", 50),
  tx("2026-12-04", "Fred & Ginger", "Coffee", 3),
  tx("2026-12-09", "Fred & Ginger", "Coffee", 5),
  tx("2026-12-05", "Tesco", "Groceries", 80),
  tx("2026-12-06", "Refund", "Eating out", -20),
  tx("2026-12-06", "Pot", "Savings", 100, "Pot transfer"),
];

describe("paceStatus", () => {
  it("is over once the target is passed, ahead when well above the pace line", () => {
    expect(paceStatus(10_100, 5000, 10_000)).toBe("over");
    expect(paceStatus(5600, 5000, 10_000)).toBe("ahead");
    expect(paceStatus(5500, 5000, 10_000)).toBe("on-track");
    expect(paceStatus(0, 5000, 10_000)).toBe("on-track");
  });
});

describe("buildPacing", () => {
  const pacing = buildPacing({ transactions, definitions, today: "2026-12-10" });
  const byId = Object.fromEntries(pacing.targets.map((target) => [target.id, target]));

  it("covers enabled groups and watch-list items with a target only", () => {
    expect(pacing).toMatchObject({ month: "2026-12", day: 10, days: 31 });
    expect(Object.keys(byId).sort()).toEqual(["coffee", "eating", "takeaway"]);
  });

  it("counts each payment under the first group that matches, as the dashboard does", () => {
    expect(byId.takeaway).toMatchObject({
      spent: 6500,
      target: 6000,
      remaining: -500,
      status: "over",
      lastMonth: { month: "2026-11", spent: 4000 },
    });
    // Pizza Place only; Deliveroo went to Takeaway, and refunds are not spending.
    expect(byId.eating).toMatchObject({ spent: 5000, expected: 9677, status: "on-track" });
    expect(byId.eating?.lastMonth.spent).toBe(2500);
  });

  it("paces watch-list items independently of groups", () => {
    // £8 by day 10 of 31 against £20: the pace line is £6.45, and £8 is more than 10% above it.
    expect(byId.coffee).toMatchObject({ spent: 800, expected: 645, status: "ahead" });
  });

  it("puts targets that need attention first", () => {
    expect(pacing.targets.map((target) => target.id)).toEqual(["takeaway", "coffee", "eating"]);
  });

  it("ignores payments dated after today", () => {
    const early = buildPacing({ transactions, definitions, today: "2026-12-02" });
    expect(early.targets.find((target) => target.id === "eating")?.spent).toBe(0);
    expect(early.targets.find((target) => target.id === "takeaway")?.spent).toBe(3500);
  });
});
