import { describe, expect, it } from "vitest";

import { RECIPE_BACK_TO_MENU, recipeBackLink } from "~/lib/recipe-back-link";

describe("recipeBackLink", () => {
  it("returns to the Menu when the recipe was opened from it", () => {
    expect(recipeBackLink(RECIPE_BACK_TO_MENU, "p1")).toEqual({
      to: "/p1/shopping",
      label: "Menu",
    });
  });

  it("falls back to Recipes", () => {
    expect(recipeBackLink(null, "p1").label).toBe("Recipes");
    expect(recipeBackLink({ other: true }, "p1").label).toBe("Recipes");
  });
});
