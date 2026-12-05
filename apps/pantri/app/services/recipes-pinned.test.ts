import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "~/db/schema";
import type { Database } from "~/lib/db.server";
import { createRecipesService } from "~/services/recipes.service";
import type { PantriContext } from "~/services/types";

vi.mock("~/lib/context.server", () => ({
  getPantriEnv: () => ({ BETTER_AUTH_URL: "https://pantri.test" }),
  getWorkerEnv: () => ({}),
}));

const USER_ID = "user-1";
let db: Database;

function context(pantryId: string): PantriContext {
  return {
    db,
    userId: USER_ID,
    pantryId,
    photosBucket: {} as R2Bucket,
    recipeShares: {} as KVNamespace,
  };
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  const local = drizzle({ client, schema });
  await migrate(local, { migrationsFolder: "./drizzle" });
  await local
    .insert(schema.user)
    .values({ id: USER_ID, name: "Test", email: "test@example.com", emailVerified: true });
  await local.insert(schema.pantries).values([
    { id: "pantry-a", name: "A" },
    { id: "pantry-b", name: "B" },
  ]);
  db = local as unknown as Database;
});

describe("recipe pinning", () => {
  it("defaults to unpinned and toggles without touching updatedAt", async () => {
    const recipes = createRecipesService(context("pantry-a"));
    const created = await recipes.create({ name: "Usual suspects", ingredients: [], steps: [] });
    expect(created.pinned).toBe(false);

    expect(await recipes.setPinned(created.id, true)).toBe(true);
    const pinned = await recipes.get(created.id);
    expect(pinned?.pinned).toBe(true);
    expect(pinned?.updatedAt.getTime()).toBe(created.updatedAt.getTime());

    await recipes.setPinned(created.id, false);
    expect((await recipes.get(created.id))?.pinned).toBe(false);
  });

  it("only pins recipes in the current pantry", async () => {
    const own = createRecipesService(context("pantry-a"));
    const other = createRecipesService(context("pantry-b"));
    const created = await own.create({ name: "Bao buns", ingredients: [], steps: [] });

    expect(await other.setPinned(created.id, true)).toBe(false);
    expect((await own.get(created.id))?.pinned).toBe(false);
  });

  it("keeps the pin when the recipe is edited", async () => {
    const recipes = createRecipesService(context("pantry-a"));
    const created = await recipes.create({ name: "BBQ", ingredients: [], steps: [] });
    await recipes.setPinned(created.id, true);
    await recipes.update(created.id, { name: "BBQ night", ingredients: [], steps: [] });
    expect((await recipes.get(created.id))?.pinned).toBe(true);
  });
});
