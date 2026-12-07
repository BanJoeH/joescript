import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, describe, expect, it } from "vitest";

import * as schema from "~/db/schema";
import { buildRuleSet, classify, type RuleSet, validatePattern } from "~/services/rules";

describe("validatePattern", () => {
  it("accepts ordinary patterns", () => {
    expect(validatePattern("Shell|\\bBP\\b|Petrol")).toBeNull();
    expect(validatePattern("^(Tax Free Childcare|Nicola Porter)$")).toBeNull();
  });

  it("rejects invalid, very long or catastrophic patterns", () => {
    expect(validatePattern("(unclosed")).toMatch(/not a valid/);
    expect(validatePattern("a".repeat(201))).toMatch(/under 200/);
    expect(validatePattern("(a+)+$")).toMatch(/Nested repeats/);
    expect(validatePattern("(\\w*)*")).toMatch(/Nested repeats/);
  });
});

describe("seeded rules", () => {
  let rules: RuleSet;

  beforeAll(async () => {
    const db = drizzle({ client: createClient({ url: ":memory:" }), schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    rules = buildRuleSet(await db.select().from(schema.rules));
  });

  const label = (category: string, payee: string) => classify(rules, { category, payee }).label;
  const watch = (category: string, payee: string) =>
    classify(rules, { category, payee }).watchIds.map(
      (id) => rules.watch.find((rule) => rule.id === id)?.name,
    );

  it("seeds commitments", () => {
    expect(classify(rules, { category: "Bills", payee: "Octopus Energy" }).bucket).toBe(
      "commitment",
    );
    expect(label("Family", "Tax Free Childcare")).toBe("Childcare and family");
    expect(label("Family", "Nicola Porter")).toBe("Childcare and family");
    expect(label("Family", "Nicola Porterhouse")).toBe("Other flexible");
  });

  it("seeds flexible groups in the agreed order", () => {
    expect(label("Eating out", "Deliveroo")).toBe("Deliveroo");
    expect(label("Shopping", "Amazon.co.uk")).toBe("Amazon");
    expect(label("Shopping", "Amazon Prime")).toBe("Other shopping");
    expect(label("Groceries", "Sainsbury's")).toBe("Groceries");
    expect(label("Groceries", "Monmouth Coffee Company")).toBe("Eating out & coffee");
    expect(label("Coffee", "Fred & Ginger")).toBe("Eating out & coffee");
    expect(label("Transport", "Shell Gatwick")).toBe("Fuel");
    expect(label("Transport", "BP Express")).toBe("Fuel");
    expect(label("Transport", "BPX Ltd")).toBe("Other flexible");
    expect(label("Transport", "Transport for London")).toBe("Trains & TfL");
    expect(label("Shopping", "John Lewis")).toBe("Other shopping");
  });

  it("seeds the watch list", () => {
    expect(watch("Coffee", "Fred & Ginger")).toEqual(["Coffee shops"]);
    expect(watch("Groceries", "Monmouth Coffee Company")).toEqual(["Monmouth coffee beans"]);
    expect(watch("Bills", "Octopus Energy")).toEqual(["Energy"]);
    expect(watch("Bills", "Admiral Insurance")).toEqual(["Insurance"]);
    expect(watch("Entertainment", "Amazon Prime")).toEqual(["Subscriptions"]);
    expect(watch("Shopping", "Amazon.co.uk")).toEqual(["Amazon orders"]);
  });
});
