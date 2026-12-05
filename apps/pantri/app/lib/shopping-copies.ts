import type { ShoppingRecipeRecord } from "~/services/shopping.service";

/** How many copies of each saved recipe are on this week's shopping list. */
export function countShoppingCopiesByRecipe(
  shoppingRecipes: Pick<ShoppingRecipeRecord, "sourceRecipeId">[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { sourceRecipeId } of shoppingRecipes) {
    if (!sourceRecipeId) continue;
    counts.set(sourceRecipeId, (counts.get(sourceRecipeId) ?? 0) + 1);
  }
  return counts;
}

export function shoppingCopiesLabel(count: number) {
  return `${count} on list`;
}
