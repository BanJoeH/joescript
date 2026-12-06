import { describe, expect, it } from "vitest";

import {
  MONZO_COLUMNS,
  mapColumns,
  parseAmountPence,
  parseMonzoRows,
  payeeOf,
  SheetFormatError,
} from "~/services/monzo-rows";

const HEADER = Object.values(MONZO_COLUMNS);

function row(overrides: Partial<Record<keyof typeof MONZO_COLUMNS, string | number>>) {
  const base: Record<keyof typeof MONZO_COLUMNS, string | number> = {
    id: "tx_1",
    date: "15/07/2026",
    time: "13:45:10",
    type: "Card payment",
    name: "Corner Shop",
    emoji: "",
    category: "Groceries",
    amount: "-12.34",
    currency: "GBP",
    localAmount: "-12.34",
    localCurrency: "GBP",
    notes: "",
    address: "",
    receipt: "",
    description: "CORNER SHOP LONDON",
    categorySplit: "",
    potName: "",
  };
  const merged = { ...base, ...overrides };
  return (Object.keys(MONZO_COLUMNS) as (keyof typeof MONZO_COLUMNS)[]).map((key) => merged[key]);
}

describe("mapColumns", () => {
  it("finds columns by header name, in any order", () => {
    const reversed = [...HEADER].reverse();
    const map = mapColumns(reversed);
    expect(map.id).toBe(HEADER.length - 1);
    expect(map.potName).toBe(0);
  });

  it("fails loudly when a required column is missing", () => {
    expect(() => mapColumns(HEADER.filter((name) => name !== "Amount"))).toThrow(SheetFormatError);
  });
});

describe("parseAmountPence", () => {
  it("handles numbers and the string forms Sheets returns", () => {
    expect(parseAmountPence(-12.34)).toBe(-1234);
    expect(parseAmountPence("-12.34")).toBe(-1234);
    expect(parseAmountPence("£1,234.50")).toBe(123450);
    expect(parseAmountPence("−3.00")).toBe(-300);
    expect(parseAmountPence("0.1")).toBe(10);
    expect(parseAmountPence("abc")).toBeNull();
  });
});

describe("parseMonzoRows", () => {
  const columns = mapColumns(HEADER);

  it("parses UK local date and time into a UTC instant and UK calendar fields", () => {
    const { transactions } = parseMonzoRows(
      [
        row({ date: "15/07/2026", time: "00:30:00" }),
        row({ id: "tx_2", date: "15/01/2026", time: "00:30:00" }),
      ],
      columns,
      2,
    );
    // BST: 00:30 on 15 July is 23:30 UTC the day before.
    expect(transactions[0]?.occurredAt.toISOString()).toBe("2026-07-14T23:30:00.000Z");
    expect(transactions[0]?.localDate).toBe("2026-07-15");
    expect(transactions[0]?.month).toBe("2026-07");
    // GMT: no offset.
    expect(transactions[1]?.occurredAt.toISOString()).toBe("2026-01-15T00:30:00.000Z");
  });

  it("keeps sheet row numbers and skips blank or unreadable rows by position only", () => {
    const { transactions, issues } = parseMonzoRows(
      [
        row({}),
        Array(HEADER.length).fill(""),
        row({ id: "tx_3", amount: "oops" }),
        row({ id: "tx_4", date: "31/02/2026" }),
      ],
      columns,
      10,
    );
    expect(transactions.map((t) => [t.id, t.sheetRow])).toEqual([["tx_1", 10]]);
    expect(issues).toEqual([
      { sheetRow: 12, column: "Amount" },
      { sheetRow: 13, column: "Date" },
    ]);
  });

  it("falls back to the description when Monzo leaves the name empty", () => {
    const { transactions } = parseMonzoRows(
      [row({ name: "", type: "Flex", description: "Flex payment" })],
      columns,
      2,
    );
    const first = transactions[0];
    if (!first) throw new Error("expected a row");
    expect(payeeOf(first.private)).toBe("Flex payment");
  });

  it("names pot transfers after the pot", () => {
    const fields = { name: "", potName: "Holiday", description: "pot_0000abc" };
    expect(payeeOf(fields)).toBe("Holiday");
    expect(payeeOf({ ...fields, potName: "" })).toBe("pot_0000abc");
    expect(payeeOf({ name: "", potName: "", description: "" })).toBe("Unknown");
  });

  it("changes the fingerprint when a row is recategorised", () => {
    const before = parseMonzoRows([row({ category: "General" })], columns, 2).transactions[0];
    const after = parseMonzoRows([row({ category: "Groceries" })], columns, 2).transactions[0];
    expect(before?.fingerprint).not.toBe(after?.fingerprint);
  });
});
