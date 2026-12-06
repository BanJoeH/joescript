import { describe, expect, it } from "vitest";

import { buildPacing, paceStatus, suggestTarget } from "~/services/pacing";
import type { RuleDefinition } from "~/services/rules";
import type { DataBounds, EngineTransaction } from "~/services/spending.engine";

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
    amountPence: Math.round(-pounds * 100),
    payee,
  };
}

const HISTORY = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

const definitions = [
  rule({ id: "bills", kind: "commitment", categories: ["Bills"], monthlyTargetPence: 10000 }),
  rule({ id: "takeaway", kind: "group", name: "Takeaway", pattern: "Deliveroo" }),
  rule({
    id: "eating",
    kind: "group",
    name: "Eating out",
    categories: ["Eating out"],
    sortOrder: 1,
    monthlyTargetPence: 30000,
  }),
  rule({ id: "food", kind: "group", name: "Groceries", categories: ["Groceries"], sortOrder: 2 }),
  rule({ id: "books", kind: "group", name: "Books", categories: ["Books"], sortOrder: 3 }),
  rule({
    id: "off",
    kind: "group",
    name: "Off",
    categories: ["Shopping"],
    sortOrder: 4,
    enabled: false,
  }),
  rule({
    id: "coffee",
    kind: "watch",
    name: "Coffee",
    categories: ["Coffee"],
    monthlyTargetPence: 2000,
  }),
  rule({ id: "watch-deliveroo", kind: "watch", name: "Deliveroo", pattern: "Deliveroo" }),
];

const transactions = [
  // History: Deliveroo £40 a month (one £100 month), Tesco £320, Books £5, Bills, Shopping.
  ...HISTORY.flatMap((month) => [
    tx(`${month}-05`, "Deliveroo", "Eating out", month === "2026-09" ? 100 : 40),
    ...[3, 10, 17, 24].map((day) =>
      tx(`${month}-${String(day).padStart(2, "0")}`, "Tesco", "Groceries", 80),
    ),
    tx(`${month}-12`, "Waterstones", "Books", 5),
    tx(`${month}-01`, "Octopus", "Bills", 90),
    tx(`${month}-20`, "John Lewis", "Shopping", 60),
  ]),
  // This month, up to the 10th of 31 days.
  tx("2026-12-02", "Deliveroo", "Eating out", 35),
  tx("2026-12-08", "Deliveroo", "Eating out", 30),
  tx("2026-12-03", "Pizza Place", "Eating out", 50),
  tx("2026-12-04", "Fred & Ginger", "Coffee", 3),
  tx("2026-12-09", "Fred & Ginger", "Coffee", 5),
  tx("2026-12-05", "Tesco", "Groceries", 80),
  tx("2026-12-11", "Tesco", "Groceries", 80), // after today: ignored
  tx("2026-12-06", "Refund", "Eating out", -20),
  tx("2026-12-06", "Pot", "Savings", 100, "Pot transfer"),
];

const bounds: DataBounds = { firstMonthByAccount: { joint: "2026-05" }, latestDate: "2026-12-10" };

describe("paceStatus", () => {
  it("is over once the limit is passed, ahead when well above the pace line", () => {
    expect(paceStatus(10_100, 5000, 10_000)).toBe("over");
    expect(paceStatus(5600, 5000, 10_000)).toBe("ahead");
    expect(paceStatus(5500, 5000, 10_000)).toBe("on-track");
    expect(paceStatus(0, 5000, 10_000)).toBe("on-track");
  });
});

describe("suggestTarget", () => {
  it("suggests 10% below usual, rounded down to £5", () => {
    expect(suggestTarget(32_000)).toBe(28_500);
    expect(suggestTarget(4000)).toBe(3500);
    expect(suggestTarget(500)).toBeNull();
  });
});

describe("buildPacing", () => {
  const pacing = buildPacing({ transactions, definitions, bounds, today: "2026-12-10" });
  const byId = Object.fromEntries(pacing.items.map((item) => [item.id, item]));

  it("needs no setup: every flexible group is paced against its usual month", () => {
    expect(pacing).toMatchObject({ month: "2026-12", day: 10, days: 31, usualMonths: HISTORY });
    // Usual is the median, so one expensive month does not move it.
    expect(byId.takeaway).toMatchObject({
      usual: 4000,
      limit: 4000,
      limitSource: "usual",
      target: null,
      spent: 6500,
      status: "over",
      suggestedTarget: 3500,
      // Deliveroo usually lands on the 5th, so all of it is expected by the 10th.
      expected: 4000,
      lastMonth: { month: "2026-11", spent: 4000 },
    });
    // Two of the four weekly shops usually land by the 10th, so the pace is half, not 10/31.
    expect(byId.food).toMatchObject({
      usual: 32_000,
      spent: 8000,
      expected: 16_000,
      status: "on-track",
      suggestedTarget: 28_500,
    });
  });

  it("paces a target by the usual shape of the month", () => {
    const withTarget = buildPacing({
      transactions,
      definitions: definitions.map((entry) =>
        entry.id === "food" ? { ...entry, monthlyTargetPence: 28_000 } : entry,
      ),
      bounds,
      today: "2026-12-10",
    });
    const food = withTarget.items.find((item) => item.id === "food");
    expect(food).toMatchObject({ limitSource: "target", limit: 28_000, expected: 14_000 });
  });

  it("uses a target instead of usual where one is set, and stops suggesting", () => {
    // Pizza Place only: Deliveroo went to Takeaway, and refunds are not spending.
    // No eating-out history beyond Deliveroo, so the pace is an even spread.
    expect(byId.eating).toMatchObject({
      limit: 30_000,
      limitSource: "target",
      usual: 0,
      spent: 5000,
      status: "on-track",
      suggestedTarget: null,
    });
  });

  it("shows watch-list items only when they have a target", () => {
    expect(byId.coffee).toMatchObject({
      kind: "watch",
      spent: 800,
      expected: 645,
      status: "ahead",
    });
    expect(byId["watch-deliveroo"]).toBeUndefined();
  });

  it("leaves out commitments, disabled rules and groups that are usually tiny", () => {
    expect(Object.keys(byId).sort()).toEqual(["coffee", "eating", "food", "takeaway"]);
  });

  it("puts what needs attention first", () => {
    expect(pacing.items.map((item) => item.id)).toEqual(["takeaway", "coffee", "food", "eating"]);
  });

  it("has no usual without three full months, so only targets show", () => {
    const fresh = buildPacing({
      transactions,
      definitions,
      bounds: { firstMonthByAccount: { joint: "2026-10" }, latestDate: "2026-12-10" },
      today: "2026-12-10",
    });
    expect(fresh.usualMonths).toEqual(["2026-11"]);
    expect(fresh.items.map((item) => [item.id, item.usual])).toEqual([
      ["coffee", null],
      ["eating", null],
    ]);
  });
});
