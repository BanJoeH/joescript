import { describe, expect, it } from "vitest";

import { detectRecurring, yearlyChange } from "~/services/recurring";
import { buildRuleSet } from "~/services/rules";
import type { EngineTransaction } from "~/services/spending.engine";

let n = 0;
function tx(
  localDate: string,
  payee: string,
  pounds: number,
  extra: Partial<EngineTransaction> = {},
): EngineTransaction {
  n += 1;
  return {
    id: `tx_${String(n).padStart(4, "0")}`,
    accountId: "personal",
    localDate,
    type: "Card payment",
    category: "Entertainment",
    amountPence: -Math.round(pounds * 100),
    payee,
    ...extra,
  };
}

/** One payment per month on `day`, from `from` for `count` months. */
function monthly(
  payee: string,
  from: string,
  count: number,
  pounds: number | ((i: number) => number),
  extra: Partial<EngineTransaction> = {},
) {
  const [year, month] = from.split("-").map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const first = new Date(Date.UTC(year, month - 1 + i, 1));
    const lastDay = new Date(Date.UTC(year, month + i, 0)).getUTCDate();
    const d = new Date(
      first.getTime() + (Math.min(Number(from.slice(8, 10)), lastDay) - 1) * 86_400_000,
    );
    return tx(
      d.toISOString().slice(0, 10),
      payee,
      typeof pounds === "number" ? pounds : pounds(i),
      extra,
    );
  });
}

function weekly(payee: string, from: string, count: number, pounds: (i: number) => number) {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    tx(new Date(start + i * 7 * 86_400_000).toISOString().slice(0, 10), payee, pounds(i), {
      category: "Groceries",
    }),
  );
}

const TODAY = "2026-12-10";

function find(rows: EngineTransaction[], payee: string) {
  return detectRecurring(rows, TODAY).filter((item) => item.payee === payee);
}

describe("detectRecurring", () => {
  it("finds a monthly subscription with its yearly cost and next date", () => {
    const [netflix] = find(monthly("Netflix", "2026-01-15", 11, 10.99), "Netflix");
    expect(netflix).toMatchObject({
      cadence: "monthly",
      amount: 1099,
      variable: false,
      yearlyCost: 13188,
      count: 11,
      lastDate: "2026-11-15",
      nextDate: "2026-12-15",
      status: "active",
      priceChange: null,
    });
  });

  it("copes with month-end dates and a skipped month", () => {
    const rows = monthly("Gym", "2026-01-31", 11, 30).filter(
      (row) => !row.localDate.startsWith("2026-06"),
    );
    const [gym] = find(rows, "Gym");
    expect(gym?.cadence).toBe("monthly");
    expect(gym?.count).toBe(10);
  });

  it("flags a price rise and its yearly effect", () => {
    const rows = monthly("Spotify", "2026-01-05", 12, (i) => (i < 9 ? 11.99 : 12.99));
    const [spotify] = find(rows, "Spotify");
    expect(spotify?.priceChange).toEqual({ from: 1199, to: 1299, since: "2026-10-05" });
    expect(spotify && yearlyChange(spotify)).toBe(1200);
    expect(spotify?.yearlyCost).toBe(15588);
  });

  it("does not mistake a weekly shop with varying totals for a subscription", () => {
    const rows = weekly("Tesco", "2026-06-06", 26, (i) => 40 + ((i * 37) % 60));
    expect(find(rows, "Tesco")).toEqual([]);
  });

  it("finds a weekly payment with a steady amount", () => {
    const [cleaner] = find(
      weekly("Cleaner", "2026-09-04", 14, () => 45),
      "Cleaner",
    );
    expect(cleaner).toMatchObject({ cadence: "weekly", yearlyCost: 45 * 100 * 52 });
  });

  it("keeps variable direct debits, estimating the yearly cost", () => {
    const rows = monthly(
      "Octopus Energy",
      "2026-01-01",
      12,
      (i) => [140, 120, 95, 80, 70, 60, 60, 65, 80, 100, 125, 150][i] as number,
      {
        type: "Direct Debit",
        category: "Bills",
      },
    );
    const [energy] = find(rows, "Octopus Energy");
    expect(energy).toMatchObject({ cadence: "monthly", variable: true, amount: 15000 });
    expect(energy?.yearlyCost).toBe(Math.round(((100 + 125 + 150) / 3) * 100) * 12);
  });

  it("separates two subscriptions billed by one company", () => {
    const rows = [
      ...monthly("Apple", "2026-03-03", 9, 0.99),
      ...monthly("Apple", "2026-03-20", 9, 2.99),
    ];
    const apple = find(rows, "Apple");
    expect(apple.map((item) => item.amount).sort((a, b) => a - b)).toEqual([99, 299]);
  });

  it("does not treat coincidental repeat prices at a busy payee as a subscription", () => {
    const rows = [
      tx("2025-07-12", "Fred & Ginger", 4.41),
      tx("2026-07-12", "Fred & Ginger", 4.41),
      // 70 visits, two to five days apart, at whatever was ordered.
      ...Array.from({ length: 70 }, (_, i) => {
        const day = 2 + i * 3 + ((i * 7) % 3) - 1;
        const date = new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10);
        return tx(
          date,
          "Fred & Ginger",
          [3.2, 3.6, 4.05, 4.41, 2.9, 3.6, 4.05][(i * 5) % 7] as number,
        );
      }),
    ];
    expect(find(rows, "Fred & Ginger")).toEqual([]);
  });

  it("finds yearly payments from two years", () => {
    const rows = [tx("2025-03-01", "TV Licence", 169.5), tx("2026-03-01", "TV Licence", 174.5)];
    const [licence] = find(rows, "TV Licence");
    expect(licence).toMatchObject({ cadence: "yearly", nextDate: "2027-03-01", yearlyCost: 17450 });
  });

  it("marks payments that have stopped", () => {
    const [old] = find(monthly("Disney Plus", "2026-01-12", 6, 7.99), "Disney Plus");
    expect(old).toMatchObject({ status: "stopped", lastDate: "2026-06-12" });
  });

  it("ignores pot transfers, money in and irregular one-offs", () => {
    const rows = [
      ...monthly("Savings", "2026-01-01", 11, 100, { type: "Pot transfer" }),
      ...monthly("Salary", "2026-01-25", 11, -2500),
      tx("2026-02-03", "John Lewis", 80),
      tx("2026-02-19", "John Lewis", 80),
      tx("2026-07-30", "John Lewis", 80),
    ];
    expect(detectRecurring(rows, TODAY)).toEqual([]);
  });

  it("labels each payment with the rule it falls under", () => {
    const rules = buildRuleSet([
      {
        id: "bills",
        kind: "commitment",
        name: "Bills",
        sortOrder: 0,
        enabled: true,
        categories: ["Bills"],
        pattern: null,
        excludePattern: null,
        caseInsensitive: false,
        monthlyTargetPence: null,
      },
    ]);
    const rows = [
      ...monthly("Council Tax", "2026-01-01", 11, 182, { category: "Bills" }),
      ...monthly("Netflix", "2026-01-15", 11, 10.99),
    ];
    const found = detectRecurring(rows, TODAY, rules);
    expect(found.map((item) => [item.payee, item.bucket, item.label])).toEqual([
      ["Council Tax", "commitment", "Bills"],
      ["Netflix", "flexible", "Other flexible"],
    ]);
  });
});
