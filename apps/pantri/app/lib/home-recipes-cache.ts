import type { OddBit } from "~/lib/recipe-schema";
import type { RecipeRecord } from "~/services/recipes.service";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

const recipesByPantry = new Map<string, RecipeRecord[]>();

export type HomeShopping = { shoppingRecipes: ShoppingRecipeRecord[]; oddBits: OddBit[] };
const shoppingByPantry = new Map<string, HomeShopping>();

/**
 * Remember the recipes the home loader returned, for a recipe opened from the home page.
 * The loader always loads recipes, so an empty list is the pantry's real list (say, another
 * device deleted the last recipe): it replaces the cached one rather than falling back to it.
 */
export function resolveHomeRecipes(
  pantryId: string,
  loaderRecipes: RecipeRecord[],
): RecipeRecord[] {
  recipesByPantry.set(pantryId, loaderRecipes);
  return loaderRecipes;
}

/** The home page's menu, kept so a recipe opened from it can count its copies at once. */
export function rememberHomeShopping(pantryId: string, shopping: HomeShopping) {
  shoppingByPantry.set(pantryId, shopping);
}

/** A recipe as the home page last loaded it, to show while the server's copy is fetched. */
export function findHomeRecipe(pantryId: string, recipeId: string): RecipeRecord | null {
  return recipesByPantry.get(pantryId)?.find((recipe) => recipe.id === recipeId) ?? null;
}

export function findHomeShopping(pantryId: string): HomeShopping | null {
  return shoppingByPantry.get(pantryId) ?? null;
}

/** This device changed a recipe: the home page's copy is out of date until it reloads. */
export function forgetHomeRecipe(pantryId: string, recipeId: string) {
  const recipes = recipesByPantry.get(pantryId);
  if (!recipes?.some((recipe) => recipe.id === recipeId)) return;
  recipesByPantry.set(
    pantryId,
    recipes.filter((recipe) => recipe.id !== recipeId),
  );
}

export function clearHomeRecipesCache(pantryId?: string) {
  if (pantryId) {
    recipesByPantry.delete(pantryId);
    shoppingByPantry.delete(pantryId);
    return;
  }

  recipesByPantry.clear();
  shoppingByPantry.clear();
}
