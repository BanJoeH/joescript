import { describe, expect, it } from "vitest";

import {
  clearHomeRecipesCache,
  findHomeRecipe,
  forgetHomeRecipe,
  resolveHomeRecipes,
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
    expect(findHomeRecipe("pantry-1", "a")?.id).toBe("a");
  });

  it("takes an empty list as the pantry's real list (last recipe deleted elsewhere)", () => {
    clearHomeRecipesCache();
    resolveHomeRecipes("pantry-1", [recipe("a")]);
    expect(resolveHomeRecipes("pantry-1", [])).toEqual([]);
    expect(findHomeRecipe("pantry-1", "a")).toBeNull();
  });

  it("returns empty when loader and cache are both empty", () => {
    clearHomeRecipesCache("pantry-2");
    expect(resolveHomeRecipes("pantry-2", [])).toEqual([]);
  });
});

describe("findHomeRecipe and forgetHomeRecipe", () => {
  it("finds a recipe the home page loaded, until this device changes it", () => {
    clearHomeRecipesCache();
    const loaded = [recipe("r1"), recipe("r2")];
    resolveHomeRecipes("pantry-1", loaded);
    expect(findHomeRecipe("pantry-1", "r1")?.name).toBe("Recipe r1");
    expect(findHomeRecipe("pantry-1", "missing")).toBeNull();

    forgetHomeRecipe("pantry-1", "r1");
    expect(findHomeRecipe("pantry-1", "r1")).toBeNull();
    expect(findHomeRecipe("pantry-1", "r2")?.name).toBe("Recipe r2");
    // The home page's own data is left alone.
    expect(loaded).toHaveLength(2);
  });
});
