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

describe("recipe cookbook source", () => {
  it("saves the book and page, and blanks become null", async () => {
    const recipes = createRecipesService(context("pantry-a"));
    const created = await recipes.create({
      name: "Dal",
      book: " Dishoom ",
      page: "97",
      ingredients: [],
      steps: [],
    });
    expect(created).toMatchObject({ book: "Dishoom", page: "97" });

    const updated = await recipes.update(created.id, {
      name: "Dal",
      book: "",
      page: "",
      ingredients: [],
      steps: [],
    });
    expect(updated).toMatchObject({ book: null, page: null });
  });

  it("lists this pantry's books once each", async () => {
    const own = createRecipesService(context("pantry-a"));
    const other = createRecipesService(context("pantry-b"));
    await own.create({ name: "Dal", book: "Dishoom", ingredients: [], steps: [] });
    await own.create({ name: "Chai", book: "Dishoom", ingredients: [], steps: [] });
    await own.create({ name: "Toast", ingredients: [], steps: [] });
    await own.create({ name: "Hummus", book: "Jerusalem", ingredients: [], steps: [] });
    await other.create({ name: "Soup", book: "Someone else's", ingredients: [], steps: [] });

    expect(await own.listBooks()).toEqual(["Dishoom", "Jerusalem"]);
    expect(await other.listBooks()).toEqual(["Someone else's"]);
  });

  it("sets just the name and source, keeping the rest of the recipe", async () => {
    const recipes = createRecipesService(context("pantry-a"));
    const created = await recipes.create({
      name: "Dal (Dishoom p97)",
      description: "Slow-cooked black dal.",
      servings: 4,
      ingredients: [{ name: "lentils", amount: 1, unit: "cup" }],
      steps: [{ order: 0, text: "Simmer" }],
    });

    const tidied = await recipes.setSource(created.id, {
      name: "Dal",
      book: "Dishoom",
      page: "97",
    });
    expect(tidied).toMatchObject({
      name: "Dal",
      book: "Dishoom",
      page: "97",
      description: "Slow-cooked black dal.",
      servings: 4,
      ingredients: [{ name: "lentils", amount: 1, unit: "cup" }],
    });
  });

  it("only tidies recipes in the current pantry", async () => {
    const own = createRecipesService(context("pantry-a"));
    const other = createRecipesService(context("pantry-b"));
    const created = await own.create({ name: "Dal (Dishoom p97)", ingredients: [], steps: [] });

    await expect(other.setSource(created.id, { name: "Dal", book: "Dishoom" })).rejects.toThrow();
    expect((await own.get(created.id))?.name).toBe("Dal (Dishoom p97)");
  });
});
