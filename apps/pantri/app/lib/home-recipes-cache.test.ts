import { describe, expect, it } from "vitest";

import {
  clearHomeRecipesCache,
  findHomeRecipe,
  resolveHomeRecipes,
  updateHomeRecipe,
} from "~/lib/home-recipes-cache";
import type { RecipeRecord } from "~/services/recipes.service";

function recipe(id: string): RecipeRecord {
  return {
    id,
    name: `Recipe ${id}`,
    pantryId: "pantry-1",
    createdByUserId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    servings: null,
    description: null,
    link: null,
    book: null,
    page: null,
    ingredients: [],
    steps: [],
    shareToken: null,
    pinned: false,
  };
}

describe("resolveHomeRecipes", () => {
  it("returns loader recipes and caches them for the pantry", () => {
    clearHomeRecipesCache();
    const loaded = [recipe("a")];
    expect(resolveHomeRecipes("pantry-1", loaded)).toEqual(loaded);
    expect(resolveHomeRecipes("pantry-1", [])).toEqual(loaded);
  });

  it("returns empty when loader and cache are both empty", () => {
    clearHomeRecipesCache("pantry-2");
    expect(resolveHomeRecipes("pantry-2", [])).toEqual([]);
  });
});

describe("findHomeRecipe and updateHomeRecipe", () => {
  it("finds a recipe the home page loaded, and keeps a fresher copy of it", () => {
    clearHomeRecipesCache();
    const loaded = [{ ...recipe("r1"), coverPhotoId: "c1" }];
    resolveHomeRecipes("pantry-1", loaded);
    expect(findHomeRecipe("pantry-1", "r1")?.name).toBe(loaded[0].name);
    expect(findHomeRecipe("pantry-1", "missing")).toBeNull();

    updateHomeRecipe({ ...recipe("r1"), name: "renamed" });
    expect(findHomeRecipe("pantry-1", "r1")).toMatchObject({ name: "renamed", coverPhotoId: "c1" });
    // The home page's own data is left alone.
    expect(loaded[0].name).not.toBe("renamed");
  });
});
