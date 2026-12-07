import { describe, expect, it } from "vitest";

import { addMonths, monthsBetween } from "~/lib/months";
import { buildRuleSet, type RuleDefinition } from "~/services/rules";
import {
  buildDashboard,
  type DataBounds,
  type EngineTransaction,
  isFullMonth,
  isSpending,
  previousRange,
  requiredWindowStart,
  resolveRange,
} from "~/services/spending.engine";

let nextId = 0;
function tx(overrides: Partial<EngineTransaction>): EngineTransaction {
  nextId += 1;
  return {
    id: `tx_${nextId}`,
    accountId: "personal",
    localDate: "2026-03-10",
    type: "Card payment",
    category: "General",
    amountPence: -1000,
    payee: "Somewhere",
    ...overrides,
  };
}

function rule(
  overrides: Partial<RuleDefinition> & Pick<RuleDefinition, "kind" | "name">,
): RuleDefinition {
  return {
    id: overrides.name,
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

const NO_RULES = buildRuleSet([]);

describe("isSpending", () => {
  it("counts money out only", () => {
    expect(isSpending(tx({ amountPence: -500 }))).toBe(true);
    expect(isSpending(tx({ amountPence: 500 }))).toBe(false);
    expect(isSpending(tx({ amountPence: 0 }))).toBe(false);
  });

  it("excludes pot transfers, Transfers and Income", () => {
    expect(isSpending(tx({ type: "Pot transfer", category: "Savings" }))).toBe(false);
    expect(isSpending(tx({ category: "Transfers", type: "Faster payment" }))).toBe(false);
    expect(isSpending(tx({ category: "Income" }))).toBe(false);
    // A Savings-category card payment that is not a pot transfer still counts.
    expect(isSpending(tx({ category: "Savings", type: "Card payment" }))).toBe(true);
  });
});

describe("isFullMonth (partial-month rule)", () => {
  const bounds: DataBounds = {
    firstMonthByAccount: { personal: "2017-12", joint: "2019-01" },
    latestDate: "2026-12-06",
  };

  it("treats the latest month as partial before the 25th", () => {
    expect(isFullMonth("2026-12", bounds)).toBe(false);
    expect(isFullMonth("2026-11", bounds)).toBe(true);
  });

  it("treats the latest month as full from the 25th", () => {
    expect(isFullMonth("2026-12", { ...bounds, latestDate: "2026-12-25" })).toBe(true);
    expect(isFullMonth("2026-12", { ...bounds, latestDate: "2026-12-24" })).toBe(false);
  });

  it("treats each selected account's first month as partial", () => {
    expect(isFullMonth("2017-12", bounds)).toBe(false);
    expect(isFullMonth("2019-01", bounds)).toBe(false);
    expect(isFullMonth("2018-06", bounds)).toBe(true);
    // Personal only: January 2019 is an ordinary month.
    expect(
      isFullMonth("2019-01", {
        firstMonthByAccount: { personal: "2017-12" },
        latestDate: "2026-12-06",
      }),
    ).toBe(true);
  });

  it("is never full outside the data or with no data", () => {
    expect(isFullMonth("2017-11", bounds)).toBe(false);
    expect(isFullMonth("2027-01", bounds)).toBe(false);
    expect(isFullMonth("2026-01", { firstMonthByAccount: {}, latestDate: null })).toBe(false);
  });
});

describe("ranges", () => {
  const bounds: DataBounds = {
    firstMonthByAccount: { personal: "2017-12" },
    latestDate: "2026-12-06",
  };

  it("resolves calendar-month presets", () => {
    expect(resolveRange("this-month", "2026-12-06", bounds)).toMatchObject({
      from: "2026-12",
      to: "2026-12",
    });
    expect(resolveRange("3m", "2026-12-06", bounds)).toMatchObject({
      from: "2026-10",
      to: "2026-12",
    });
    expect(resolveRange("ytd", "2026-12-06", bounds)).toMatchObject({
      from: "2026-01",
      to: "2026-12",
    });
    expect(resolveRange("12m", "2026-12-06", bounds)).toMatchObject({
      from: "2026-01",
      to: "2026-12",
    });
    expect(resolveRange("all", "2026-12-06", bounds)).toMatchObject({
      from: "2017-12",
      to: "2026-12",
    });
  });

  it("compares with the same number of months before", () => {
    expect(previousRange(resolveRange("3m", "2026-12-06", bounds))).toEqual({
      from: "2026-07",
      to: "2026-09",
    });
    expect(previousRange(resolveRange("all", "2026-12-06", bounds))).toBeNull();
  });

  it("fetches enough history for the comparison and the trend cards", () => {
    expect(requiredWindowStart(resolveRange("this-month", "2026-12-06", bounds), bounds)).toBe(
      "2026-06",
    );
  });
});

describe("rule order", () => {
  const rules = buildRuleSet([
    rule({ kind: "commitment", name: "Bills", categories: ["Bills"] }),
    rule({
      kind: "group",
      name: "Deliveroo",
      pattern: "Deliveroo",
      caseInsensitive: true,
      sortOrder: 0,
    }),
    rule({
      kind: "group",
      name: "Groceries",
      categories: ["Groceries"],
      excludePattern: "Monmouth",
      sortOrder: 1,
    }),
    rule({
      kind: "group",
      name: "Eating out & coffee",
      categories: ["Eating out", "Coffee"],
      pattern: "Monmouth",
      sortOrder: 2,
    }),
    rule({
      kind: "group",
      name: "Amazon",
      pattern: "^Amazon",
      excludePattern: "Amazon Prime",
      sortOrder: 3,
    }),
    rule({ kind: "watch", name: "Coffee shops", categories: ["Coffee"], pattern: "Fred & Ginger" }),
    rule({ kind: "watch", name: "Monmouth beans", pattern: "Monmouth" }),
  ]);

  function label(overrides: Partial<EngineTransaction>) {
    const data = buildDashboard({
      transactions: [tx({ localDate: "2026-03-10", ...overrides })],
      rules,
      range: { preset: "3m", from: "2026-01", to: "2026-03" },
      bounds: { firstMonthByAccount: { personal: "2017-12" }, latestDate: "2026-03-30" },
      accountIds: ["personal"],
      today: "2026-03-30",
    });
    const month = data.monthly.find((row) => row.month === "2026-03");
    const group = data.trends.find((trend) => trend.series.some((point) => point.total > 0));
    return {
      commitments: month?.commitments,
      flexible: month?.flexible,
      group: group?.name,
      watch: data.watch.filter((w) => w.count > 0).map((w) => w.name),
    };
  }

  it("checks commitments before flexible groups", () => {
    expect(label({ category: "Bills", payee: "Deliveroo" })).toMatchObject({
      commitments: 1000,
      flexible: 0,
      group: undefined,
    });
  });

  it("uses the first matching group in order", () => {
    expect(label({ category: "Eating out", payee: "DELIVEROO" }).group).toBe("Deliveroo");
  });

  it("applies exclusions, so Monmouth groceries fall through to eating out & coffee", () => {
    expect(label({ category: "Groceries", payee: "Monmouth Coffee" }).group).toBe(
      "Eating out & coffee",
    );
    expect(label({ category: "Groceries", payee: "Corner Shop" }).group).toBe("Groceries");
  });

  it("keeps Amazon Prime out of Amazon and anything unmatched in Other flexible", () => {
    expect(label({ payee: "Amazon Marketplace" }).group).toBe("Amazon");
    expect(label({ payee: "Amazon Prime" }).group).toBe("Other flexible");
  });

  it("lets one row match several watch-list rules", () => {
    expect(label({ category: "Coffee", payee: "Monmouth Coffee" }).watch).toEqual([
      "Coffee shops",
      "Monmouth beans",
    ]);
  });

  it("ignores disabled rules", () => {
    const disabled = buildRuleSet([
      rule({ kind: "commitment", name: "Bills", categories: ["Bills"], enabled: false }),
    ]);
    expect(disabled.commitments).toHaveLength(0);
  });
});

describe("buildDashboard", () => {
  const bounds: DataBounds = {
    firstMonthByAccount: { personal: "2025-01", joint: "2025-01" },
    latestDate: "2026-03-10",
  };
  const accountIds = ["personal", "joint"];

  function monthlySpend(months: string[], amount: number, accountId = "personal") {
    return months.map((month) => tx({ localDate: `${month}-05`, amountPence: -amount, accountId }));
  }

  it("averages full months only and compares with the previous period", () => {
    const range = resolveRange("3m", "2026-03-10", bounds); // Jan–Mar 2026, March partial
    const data = buildDashboard({
      transactions: [
        ...monthlySpend(["2025-10", "2025-11", "2025-12"], 10_000),
        ...monthlySpend(["2026-01", "2026-02"], 12_000),
        ...monthlySpend(["2026-03"], 3_000),
      ],
      rules: NO_RULES,
      range,
      bounds,
      accountIds,
      today: "2026-03-10",
    });
    expect(data.headline.totalSpent).toBe(27_000);
    expect(data.headline.fullMonths).toBe(2);
    expect(data.headline.averagePerFullMonth).toBe(12_000);
    expect(data.headline.change).toMatchObject({ kind: "average", previous: 10_000, pct: 20 });
    expect(data.monthly.map((row) => row.partial)).toEqual([false, false, true]);
  });

  it("compares this month to date with the same days last month", () => {
    const data = buildDashboard({
      transactions: [
        tx({ localDate: "2026-02-03", amountPence: -2_000 }),
        tx({ localDate: "2026-02-20", amountPence: -9_000 }),
        tx({ localDate: "2026-03-04", amountPence: -3_000 }),
      ],
      rules: NO_RULES,
      range: resolveRange("this-month", "2026-03-10", bounds),
      bounds,
      accountIds,
      today: "2026-03-10",
    });
    expect(data.headline.averagePerFullMonth).toBeNull();
    expect(data.headline.change).toEqual({
      kind: "to-date",
      current: 3_000,
      previous: 2_000,
      pct: 50,
    });
  });

  it("splits months by account and reports net into pots", () => {
    const data = buildDashboard({
      transactions: [
        tx({ localDate: "2026-02-01", amountPence: -1_000, accountId: "personal" }),
        tx({ localDate: "2026-02-02", amountPence: -4_000, accountId: "joint" }),
        tx({
          localDate: "2026-02-03",
          amountPence: -5_000,
          type: "Pot transfer",
          category: "Savings",
        }),
        tx({
          localDate: "2026-02-04",
          amountPence: 1_500,
          type: "Pot transfer",
          category: "Savings",
          accountId: "joint",
        }),
        tx({ localDate: "2026-02-05", amountPence: -7_000, category: "Transfers" }),
      ],
      rules: NO_RULES,
      range: { preset: "3m", from: "2026-01", to: "2026-03" },
      bounds,
      accountIds,
      today: "2026-03-10",
    });
    const feb = data.monthly.find((row) => row.month === "2026-02");
    expect(feb?.byAccount).toEqual({ personal: 1_000, joint: 4_000 });
    expect(data.headline.totalSpent).toBe(5_000);
    expect(data.headline.netIntoPots).toBe(3_500);
  });

  it("builds trend cards from the last 3 full months against the 3 before", () => {
    const months = monthsBetween("2025-09", "2026-02");
    const data = buildDashboard({
      transactions: months.map((month, i) =>
        tx({ localDate: `${month}-10`, amountPence: i < 3 ? -10_000 : -8_000, payee: "Deliveroo" }),
      ),
      rules: buildRuleSet([rule({ kind: "group", name: "Deliveroo", pattern: "Deliveroo" })]),
      range: resolveRange("3m", "2026-03-10", bounds),
      bounds,
      accountIds,
      today: "2026-03-10",
    });
    const deliveroo = data.trends.find((trend) => trend.name === "Deliveroo");
    expect(deliveroo?.series.map((point) => point.month)).toEqual(months);
    expect(deliveroo?.recentAverage).toBe(8_000);
    expect(deliveroo?.priorAverage).toBe(10_000);
    expect(deliveroo?.pct).toBe(-20);
  });

  it("ranks categories and limits top payees to 15", () => {
    const payees = Array.from({ length: 20 }, (_, i) =>
      tx({
        localDate: "2026-02-10",
        amountPence: -(i + 1) * 100,
        payee: `Payee ${i}`,
        category: i % 2 ? "Shopping" : "Groceries",
      }),
    );
    const data = buildDashboard({
      transactions: payees,
      rules: NO_RULES,
      range: { preset: "3m", from: "2026-01", to: "2026-03" },
      bounds,
      accountIds,
      today: "2026-03-10",
    });
    expect(data.topPayees).toHaveLength(15);
    expect(data.topPayees[0]).toEqual({ payee: "Payee 19", total: 2_000, count: 1 });
    expect(data.categories[0]?.category).toBe("Shopping");
  });

  it("ignores rows outside the range for totals", () => {
    const data = buildDashboard({
      transactions: [tx({ localDate: `${addMonths("2026-01", -1)}-15`, amountPence: -99_999 })],
      rules: NO_RULES,
      range: { preset: "3m", from: "2026-01", to: "2026-03" },
      bounds,
      accountIds,
      today: "2026-03-10",
    });
    expect(data.headline.totalSpent).toBe(0);
  });
});
