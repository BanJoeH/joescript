import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it } from "vitest";

import * as schema from "~/db/schema";
import type { Database } from "~/lib/db.server";
import { createRegularsService } from "~/services/regulars.service";
import type { PantriContext } from "~/services/types";

const USER_ID = "user-1";
const PANTRY_A = "pantry-a";
const PANTRY_B = "pantry-b";
const MILK_ID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

let db: Database;

function regularsFor(pantryId: string) {
  return createRegularsService({
    db,
    userId: USER_ID,
    pantryId,
    photosBucket: {} as R2Bucket,
    recipeShares: {} as KVNamespace,
  } satisfies PantriContext);
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  const local = drizzle({ client, schema });
  await migrate(local, { migrationsFolder: "./drizzle" });
  await local
    .insert(schema.user)
    .values({ id: USER_ID, name: "Test", email: "test@example.com", emailVerified: true });
  await local.insert(schema.pantries).values([
    { id: PANTRY_A, name: "A" },
    { id: PANTRY_B, name: "B" },
  ]);
  await local.insert(schema.recipes).values([
    {
      id: "usual-suspects",
      pantryId: PANTRY_A,
      name: "Usual suspects",
      pinned: true,
      ingredients: JSON.stringify([
        { name: "Milk", amount: 2, unit: "pint" },
        { name: "Bread", amount: null, unit: null },
        { name: "bread", amount: null, unit: null },
        { name: "Dishwasher tablets", amount: null, unit: null },
      ]),
    },
    { id: "other-pantry", pantryId: PANTRY_B, name: "Theirs" },
  ]);
  db = local as unknown as Database;
});

describe("regulars service", () => {
  it("adds an item once, even when an offline add is replayed", async () => {
    const regulars = regularsFor(PANTRY_A);
    await regulars.add({ id: MILK_ID, name: "Milk" });
    await regulars.add({ id: MILK_ID, name: "Milk" });
    const { items } = await regulars.list();
    expect(items).toEqual([
      { id: MILK_ID, name: "Milk", frequency: "every", status: "needed", lastBoughtAt: null },
    ]);
  });

  it("copies a recipe's names once each, without amounts, and leaves the recipe", async () => {
    const regulars = regularsFor(PANTRY_A);
    await regulars.add({ name: "milk" });
    expect(await regulars.copyFromRecipe("usual-suspects")).toBe(2);
    const { items } = await regulars.list();
    expect(items.map((item) => item.name)).toEqual(["milk", "Bread", "Dishwasher tablets"]);
    expect(await regulars.copyFromRecipe("usual-suspects")).toBe(0);
  });

  it("won't copy from another pantry's recipe", async () => {
    await expect(regularsFor(PANTRY_A).copyFromRecipe("other-pantry")).rejects.toThrow();
  });

  it("ticks by name in the shop, records when, and Start fresh resets by kind", async () => {
    const regulars = regularsFor(PANTRY_A);
    await regulars.copyFromRecipe("usual-suspects");
    const tablets = (await regulars.list()).items.find((item) => item.name.startsWith("Dish"));
    await regulars.setFrequency(tablets?.id ?? "", "sometimes");
    expect(await regulars.setPurchasedByName("milk", true)).toBe(true);

    let { items } = await regulars.list();
    const milk = items.find((item) => item.name === "Milk");
    expect(milk?.status).toBe("bought");
    expect(milk?.lastBoughtAt).toEqual(expect.any(Number));
    // Undecided when it became now-and-then, so it's a maybe.
    expect(items.find((item) => item.id === tablets?.id)?.status).toBe("maybe");

    const at = new Date(2026, 11, 20);
    await regulars.freshStart(at);
    const state = await regulars.list();
    items = state.items;
    expect(items.map((item) => item.status)).toEqual(["needed", "needed", "maybe"]);
    expect(items.find((item) => item.name === "Milk")?.lastBoughtAt).toBe(milk?.lastBoughtAt);
    expect(state.freshStartAt).toBe(at.getTime());
  });

  it("restores states for Undo, and only touches its own pantry", async () => {
    const regulars = regularsFor(PANTRY_A);
    const milk = await regulars.add({ name: "Milk" });
    await regulars.setStatus(milk.id, "bought");
    await regulars.freshStart();
    await regulars.restore({ statuses: { [milk.id]: "bought" }, freshStartAt: null });
    expect(await regulars.list()).toMatchObject({
      items: [{ status: "bought" }],
      freshStartAt: null,
    });

    await regularsFor(PANTRY_B).remove(milk.id);
    await regularsFor(PANTRY_B).setStatus(milk.id, "skipped");
    expect((await regulars.list()).items).toHaveLength(1);
    expect((await regulars.list()).items[0]?.status).toBe("bought");
  });
});
