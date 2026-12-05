import type { RecipeIngredient } from "~/lib/recipe-schema";

/** The batch sizes the scale control steps through. */
export const RECIPE_SCALES = [0.5, 1, 2, 3] as const;

export type RecipeScale = (typeof RECIPE_SCALES)[number];

export function scaleLabel(scale: number): string {
  return scale === 0.5 ? "×½" : `×${scale}`;
}

/** Next or previous batch size, clamped to the ends of the list. */
export function stepRecipeScale(scale: RecipeScale, direction: 1 | -1): RecipeScale {
  const index = RECIPE_SCALES.indexOf(scale);
  const next = Math.min(Math.max(index + direction, 0), RECIPE_SCALES.length - 1);
  return RECIPE_SCALES[next] ?? 1;
}

/** Multiply every known amount; ingredients without an amount stay as they are. */
export function scaleIngredients<T extends RecipeIngredient>(ingredients: T[], scale: number): T[] {
  if (scale === 1) return ingredients;
  return ingredients.map((ingredient) =>
    ingredient.amount == null ? ingredient : { ...ingredient, amount: ingredient.amount * scale },
  );
}
