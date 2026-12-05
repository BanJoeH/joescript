import { describe, expect, it } from "vitest";

import { scaleIngredients, scaleLabel, stepRecipeScale } from "~/lib/recipe-scale";

describe("recipe scale", () => {
  it("steps through the batch sizes and stops at the ends", () => {
    expect(stepRecipeScale(1, 1)).toBe(2);
    expect(stepRecipeScale(1, -1)).toBe(0.5);
    expect(stepRecipeScale(0.5, -1)).toBe(0.5);
    expect(stepRecipeScale(3, 1)).toBe(3);
  });

  it("labels a half batch with a fraction", () => {
    expect(scaleLabel(0.5)).toBe("×½");
    expect(scaleLabel(2)).toBe("×2");
  });

  it("multiplies amounts and leaves unmeasured ingredients alone", () => {
    const ingredients = [
      { name: "flour", amount: 250, unit: "g" },
      { name: "salt", amount: null, unit: null },
    ];
    expect(scaleIngredients(ingredients, 2)).toEqual([
      { name: "flour", amount: 500, unit: "g" },
      { name: "salt", amount: null, unit: null },
    ]);
    expect(scaleIngredients(ingredients, 1)).toBe(ingredients);
  });
});
