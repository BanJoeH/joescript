import { describe, expect, it } from "vitest";

import { groupWeekRecipes, refsToToggle } from "~/lib/shopping-week";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

function copy(
  id: string,
  sourceRecipeId: string | null,
  ingredients: Array<{
    id: string;
    name: string;
    amount: number | null;
    unit: string | null;
    purchased?: boolean;
  }>,
): ShoppingRecipeRecord {
  return {
    id,
    pantryId: "p",
    sourceRecipeId,
    name: sourceRecipeId ?? id,
    link: null,
    ingredients: ingredients.map((item) => ({ ...item, purchased: item.purchased ?? false })),
  } as ShoppingRecipeRecord;
}

describe("groupWeekRecipes", () => {
  it("merges copies of a recipe and doubles their amounts", () => {
    const [chili, ...rest] = groupWeekRecipes([
      copy("a", "chili", [
        { id: "a1", name: "Beef", amount: 500, unit: "g" },
        { id: "a2", name: "salt", amount: null, unit: null },
      ]),
      copy("b", "soup", [{ id: "b1", name: "leek", amount: 1, unit: null }]),
      copy("c", "chili", [
        { id: "c1", name: "beef", amount: 500, unit: "g", purchased: true },
        { id: "c2", name: "salt", amount: null, unit: null },
      ]),
    ]);

    expect(rest.map((group) => group.key)).toEqual(["soup"]);
    expect(chili?.copies.map((item) => item.id)).toEqual(["a", "c"]);
    expect(
      chili?.ingredients.map(({ name, amount, purchased }) => ({ name, amount, purchased })),
    ).toEqual([
      { name: "Beef", amount: 1, purchased: false },
      { name: "salt", amount: null, purchased: false },
    ]);
    expect(chili?.ingredients[0]?.unit).toBe("kg");
    expect(chili?.toBuyCount).toBe(2);
  });

  it("keeps one-off rows without a saved recipe apart", () => {
    const groups = groupWeekRecipes([copy("x", null, []), copy("y", null, [])]);
    expect(groups.map((group) => group.key)).toEqual(["x", "y"]);
  });

  it("ticks only the copies that differ", () => {
    const [chili] = groupWeekRecipes([
      copy("a", "chili", [{ id: "a1", name: "beef", amount: 1, unit: null, purchased: true }]),
      copy("c", "chili", [{ id: "c1", name: "beef", amount: 1, unit: null }]),
    ]);
    const beef = chili?.ingredients[0];
    if (!beef) throw new Error("missing");
    expect(beef.purchased).toBe(false);
    expect(refsToToggle(beef, true).map((ref) => ref.ingredientId)).toEqual(["c1"]);
    expect(refsToToggle(beef, false).map((ref) => ref.ingredientId)).toEqual(["a1"]);
  });
});
