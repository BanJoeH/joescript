import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it } from "vitest";

import * as schema from "~/db/schema";
import type { Database } from "~/lib/db.server";
import type { RuleInput } from "~/services/rule-form";
import { createRulesService, type RulesService } from "~/services/rules.service";

let service: RulesService;

const input: RuleInput = {
  kind: "group",
  name: "Takeaways",
  enabled: true,
  categories: [],
  pattern: "Just Eat",
  excludePattern: null,
  caseInsensitive: true,
  monthlyTargetPence: 8000,
};

async function names(kind: string) {
  return (await service.list()).filter((rule) => rule.kind === kind).map((rule) => rule.name);
}

beforeEach(async () => {
  const db = drizzle({ client: createClient({ url: ":memory:" }), schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  service = createRulesService(db as unknown as Database);
});

describe("rules service", () => {
  it("adds new rules at the end of their list", async () => {
    const id = await service.create(input);
    expect((await names("group")).at(-1)).toBe("Takeaways");
    expect(await service.get(id)).toMatchObject({ sortOrder: 7, monthlyTargetPence: 8000 });
  });

  it("moves a rule up and down, renumbering its list", async () => {
    await service.move("seed-group-fuel", "up");
    expect(await names("group")).toEqual([
      "Deliveroo",
      "Amazon",
      "Groceries",
      "Fuel",
      "Eating out & coffee",
      "Trains & TfL",
      "Other shopping",
    ]);
    expect(await service.move("seed-group-deliveroo", "up")).toBe(false);
    expect(await service.move("seed-group-shopping", "down")).toBe(false);
    const orders = (await service.list())
      .filter((rule) => rule.kind === "group")
      .map((rule) => rule.sortOrder);
    expect(orders).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // Other lists are untouched.
    expect((await names("commitment"))[0]).toBe("Bills");
  });

  it("moves a rule to the end of its new list when its kind changes", async () => {
    await service.update("seed-group-deliveroo", { ...input, kind: "watch", name: "Deliveroo" });
    const rule = await service.get("seed-group-deliveroo");
    expect(rule?.kind).toBe("watch");
    expect((await names("watch")).at(-1)).toBe("Deliveroo");
  });

  it("sets and clears targets, but not on commitments", async () => {
    expect(await service.setTarget("seed-group-groceries", 40_000)).toBe(true);
    expect((await service.get("seed-group-groceries"))?.monthlyTargetPence).toBe(40_000);
    expect(await service.setTarget("seed-group-groceries", null)).toBe(true);
    expect((await service.get("seed-group-groceries"))?.monthlyTargetPence).toBeNull();
    expect(await service.setTarget("seed-commit-bills", 5000)).toBe(false);
    expect((await service.get("seed-commit-bills"))?.monthlyTargetPence).toBeNull();
  });

  it("toggles and deletes", async () => {
    expect(await service.setEnabled("seed-watch-energy", false)).toBe(true);
    expect((await service.get("seed-watch-energy"))?.enabled).toBe(false);
    expect(await service.remove("seed-watch-energy")).toBe(true);
    expect(await service.get("seed-watch-energy")).toBeNull();
    expect(await service.remove("seed-watch-energy")).toBe(false);
    expect(await service.update("missing", input)).toBe(false);
  });
});
