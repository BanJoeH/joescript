import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it } from "vitest";

import * as schema from "~/db/schema";
import type { Database } from "~/lib/db.server";
import { createShoppingService } from "~/services/shopping.service";
import type { PantriContext } from "~/services/types";

const USER_ID = "user-1";
const PANTRY_A = "pantry-a";
const PANTRY_B = "pantry-b";
const RECIPE_A = "recipe-a";
const RECIPE_B = "recipe-b";
const CLIENT_ID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

let db: Database;

function shoppingFor(pantryId: string) {
  return createShoppingService({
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
    { id: RECIPE_A, pantryId: PANTRY_A, name: "Dhal" },
    { id: RECIPE_B, pantryId: PANTRY_B, name: "Soup" },
  ]);
  db = local as unknown as Database;
});

describe("addFromRecipe with an offline client id", () => {
  it("is idempotent when the same add is replayed", async () => {
    const shopping = shoppingFor(PANTRY_A);
    const first = await shopping.addFromRecipe(RECIPE_A, { id: CLIENT_ID });
    const replay = await shopping.addFromRecipe(RECIPE_A, { id: CLIENT_ID });

    expect(first.id).toBe(CLIENT_ID);
    expect(replay.id).toBe(CLIENT_ID);
    expect(await shopping.list()).toHaveLength(1);
  });

  it("treats a replay after removal as done without re-adding the item", async () => {
    const shopping = shoppingFor(PANTRY_A);
    await shopping.addFromRecipe(RECIPE_A, { id: CLIENT_ID });
    await shopping.remove(CLIENT_ID);

    const replay = await shopping.addFromRecipe(RECIPE_A, { id: CLIENT_ID });

    expect(replay.id).toBe(CLIENT_ID);
    expect(await shopping.list()).toHaveLength(0);
  });

  it("rejects ids that are not UUIDs", async () => {
    await expect(
      shoppingFor(PANTRY_A).addFromRecipe(RECIPE_A, { id: "not-a-uuid" }),
    ).rejects.toThrow("Invalid shopping list id.");
  });

  it("never returns or touches another pantry's row with the same id", async () => {
    await shoppingFor(PANTRY_B).addFromRecipe(RECIPE_B, { id: CLIENT_ID });

    await expect(shoppingFor(PANTRY_A).addFromRecipe(RECIPE_A, { id: CLIENT_ID })).rejects.toThrow(
      "Failed to add recipe to shopping list",
    );
    const [other] = await shoppingFor(PANTRY_B).list();
    expect(other.name).toBe("Soup");
  });
});
