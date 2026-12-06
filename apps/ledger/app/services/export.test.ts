import { describe, expect, it } from "vitest";

import {
  bucketTotals,
  type ExportInput,
  exportFilename,
  toCsv,
  toMarkdown,
} from "~/services/export";
import { buildRuleSet, type RuleDefinition } from "~/services/rules";
import { buildDashboard, type EngineTransaction } from "~/services/spending.engine";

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

const rules = buildRuleSet([
  rule({ id: "bills", kind: "commitment", name: "Bills", categories: ["Bills"] }),
  rule({ id: "food", kind: "group", name: "Groceries", categories: ["Groceries"] }),
  rule({ id: "watch", kind: "watch", name: "Coffee", categories: ["Coffee"] }),
]);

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
    accountId: "personal",
    localDate,
    type,
    category,
    amountPence: Math.round(pounds * 100),
    payee,
  };
}

const transactions = [
  tx("2026-09-03", "Octopus | Energy", "Bills", -100),
  tx("2026-10-03", "Octopus | Energy", "Bills", -100),
  tx("2026-10-04", "Tesco", "Groceries", -50.5),
  tx("2026-10-05", '=HYPERLINK("x")', "Coffee", -3.2),
  tx("2026-11-03", "Octopus | Energy", "Bills", -100),
  tx("2026-11-09", "Tesco", "Groceries", -40),
  tx("2026-11-10", "Savings pot", "Savings", -200, "Pot transfer"),
  tx("2026-11-11", "Salary", "Income", 3000),
];

const range = { preset: "3m" as const, from: "2026-09", to: "2026-11" };
const bounds = { firstMonthByAccount: { personal: "2026-09" }, latestDate: "2026-11-26" };
const dashboard = buildDashboard({
  transactions,
  rules,
  range,
  bounds,
  accountIds: ["personal"],
  today: "2026-11-26",
});
const input: ExportInput = {
  dashboard,
  accounts: [{ id: "personal", name: "Personal" }],
  generatedOn: "2026-11-26",
  latestDate: bounds.latestDate,
  buckets: bucketTotals(transactions, rules, range),
};

describe("bucketTotals", () => {
  it("totals spending by commitment rule and flexible group", () => {
    expect(input.buckets).toEqual([
      { bucket: "commitment", label: "Bills", total: 30000, count: 3 },
      { bucket: "flexible", label: "Groceries", total: 9050, count: 2 },
      { bucket: "flexible", label: "Other flexible", total: 320, count: 1 },
    ]);
  });
});

describe("toMarkdown", () => {
  const markdown = toMarkdown(input, { includePayees: false });

  it("summarises the view with definitions, headline and monthly table", () => {
    expect(markdown).toContain("Period: September 2026 to November 2026. Accounts: Personal.");
    expect(markdown).toContain("- Total spent: £393.70");
    expect(markdown).toContain("- Net into savings pots: £200.00");
    expect(markdown).toContain("| 2026-09 (partial) | 100.00 | 100.00 | 100.00 | 0.00 |");
    expect(markdown).toContain("| Groceries | Flexible | 90.50 | 2 |");
  });

  it("leaves out payee names unless asked", () => {
    expect(markdown).not.toContain("Tesco");
    expect(markdown).not.toContain("Octopus");
    expect(markdown).not.toContain("Top payees");

    const withPayees = toMarkdown(input, { includePayees: true });
    expect(withPayees).toContain("## Top payees");
    // Pipes in names are escaped so the table stays intact.
    expect(withPayees).toContain("| Octopus \\| Energy | 300.00 | 3 |");
  });
});

describe("toCsv", () => {
  it("writes long-format rows without payees by default", () => {
    const csv = toCsv(input, { includePayees: false });
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe("section,name,month,amount_gbp,payments,note");
    expect(lines).toContain("month,Total,2026-09,100.00,,partial");
    expect(lines).toContain("commitment,Bills,,300.00,3,");
    expect(csv).not.toContain("Tesco");
  });

  it("stops payee names being run as spreadsheet formulas", () => {
    const csv = toCsv(input, { includePayees: true });
    expect(csv).toContain(`payee,"'=HYPERLINK(""x"")",,3.20,1,`);
    expect(csv).toContain("payee,Octopus | Energy,,300.00,3,");
  });
});

describe("exportFilename", () => {
  it("names the file after the range", () => {
    expect(exportFilename(input, "md")).toBe("ledger-summary-2026-09_to_2026-11.md");
  });
});
