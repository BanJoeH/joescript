import { describe, expect, it } from "vitest";

import { countShoppingCopiesByRecipe, shoppingCopiesLabel } from "./shopping-copies";

describe("countShoppingCopiesByRecipe", () => {
  it("counts repeated copies and ignores rows with no source recipe", () => {
    const counts = countShoppingCopiesByRecipe([
      { sourceRecipeId: "a" },
      { sourceRecipeId: "b" },
      { sourceRecipeId: "a" },
      { sourceRecipeId: null },
    ]);
    expect(counts.get("a")).toBe(2);
    expect(counts.get("b")).toBe(1);
    expect(counts.size).toBe(2);
  });

  it("formats the toast count", () => {
    expect(shoppingCopiesLabel(3)).toBe("3 on list");
  });
});
