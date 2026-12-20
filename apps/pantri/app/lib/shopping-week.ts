import type { OddBit, ShoppingIngredient } from "~/lib/recipe-schema";
import { type Regular, regularShoppingLines } from "~/lib/regulars";
import {
  aggregateIngredients,
  ODD_BITS_SOURCE,
  type ShoppingLine,
} from "~/lib/shopping-aggregation";
import { formatPillQuantity, getUnitDimension, normalizeAggregatedAmount } from "~/lib/units";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

/** One copy's row behind a merged ingredient, so a tick can reach every copy. */
export type WeekIngredientRef = {
  shoppingRecipeId: string;
  ingredientId: string;
  purchased: boolean;
};

export type WeekIngredient = {
  key: string;
  name: string;
  amount: number | null;
  unit: string | null;
  notes?: string;
  /** Ticked only when every copy has it ticked. */
  purchased: boolean;
  refs: WeekIngredientRef[];
};

export type WeekRecipe = {
  key: string;
  name: string;
  link: string | null;
  sourceRecipeId: string | null;
  /** Shopping list rows for this recipe, oldest first. */
  copies: ShoppingRecipeRecord[];
  ingredients: WeekIngredient[];
  toBuyCount: number;
};

function ingredientKey(ingredient: ShoppingIngredient) {
  return [
    ingredient.name.trim().toLowerCase(),
    ingredient.unit?.trim().toLowerCase() ?? "",
    ingredient.notes?.trim().toLowerCase() ?? "",
  ].join("|");
}

/**
 * Group copies of the same saved recipe into one row. Matching ingredients are
 * merged with their amounts added up, so two copies of a recipe show double.
 */
export function groupWeekRecipes(recipes: ShoppingRecipeRecord[]): WeekRecipe[] {
  const groups = new Map<string, WeekRecipe>();

  for (const recipe of recipes) {
    const key = recipe.sourceRecipeId ?? recipe.id;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: recipe.name,
        link: recipe.link,
        sourceRecipeId: recipe.sourceRecipeId,
        copies: [],
        ingredients: [],
        toBuyCount: 0,
      };
      groups.set(key, group);
    }
    group.copies.push(recipe);

    for (const ingredient of recipe.ingredients) {
      const ref = {
        shoppingRecipeId: recipe.id,
        ingredientId: ingredient.id,
        purchased: ingredient.purchased,
      };
      const ingKey = ingredientKey(ingredient);
      const existing = group.ingredients.find((item) => item.key === ingKey);
      if (existing) {
        if (ingredient.amount != null) {
          existing.amount = (existing.amount ?? 0) + ingredient.amount;
        }
        existing.purchased = existing.purchased && ingredient.purchased;
        existing.refs.push(ref);
      } else {
        group.ingredients.push({
          key: ingKey,
          name: ingredient.name,
          amount: ingredient.amount,
          unit: ingredient.unit,
          notes: ingredient.notes,
          purchased: ingredient.purchased,
          refs: [ref],
        });
      }
    }
  }

  for (const group of groups.values()) {
    for (const item of group.ingredients) {
      // Added-up weights and volumes read better upgraded, e.g. 1000g as 1kg.
      const dimension = getUnitDimension(item.unit);
      if (
        item.refs.length > 1 &&
        item.amount != null &&
        (dimension === "mass" || dimension === "volume")
      ) {
        const normalized = normalizeAggregatedAmount(item.amount, item.unit, dimension);
        item.amount = normalized.amount;
        item.unit = normalized.unit;
      }
    }
    group.toBuyCount = group.ingredients.filter((item) => !item.purchased).length;
  }
  return [...groups.values()];
}

/** The copy rows a tick needs to change to make the merged ingredient `next`. */
export function refsToToggle(ingredient: WeekIngredient, next: boolean): WeekIngredientRef[] {
  return ingredient.refs.filter((ref) => ref.purchased !== next);
}

/** Every line on the list (recipes, odd bits, then regulars), as the in-shop page aggregates them. */
export function shoppingLines(
  recipes: ShoppingRecipeRecord[],
  oddBits: OddBit[],
  regulars: Regular[] = [],
): ShoppingLine[] {
  return [
    ...recipes.flatMap((recipe) =>
      recipe.ingredients.map((ingredient) => ({
        name: ingredient.name,
        amount: ingredient.amount,
        unit: ingredient.unit,
        purchased: ingredient.purchased,
        source: recipe.name,
      })),
    ),
    ...oddBits
      .filter((bit) => bit.name)
      .map((bit) => ({
        name: bit.name,
        amount: bit.amount,
        unit: bit.unit,
        purchased: bit.purchased,
        source: ODD_BITS_SOURCE,
      })),
    ...regularShoppingLines(regulars),
  ];
}

/** Items left to buy, counted the way the in-shop page lists them. */
export function countToBuy(
  recipes: ShoppingRecipeRecord[],
  oddBits: OddBit[],
  regulars: Regular[] = [],
): number {
  return aggregateIngredients(shoppingLines(recipes, oddBits, regulars)).filter(
    (item) => !item.purchased,
  ).length;
}

/**
 * The pill for a merged ingredient: its amount, or, when it has none (recipes from
 * before quantities existed), how many copies need it, e.g. "×2".
 */
export function weekIngredientQuantity(ingredient: WeekIngredient): string | null {
  if (ingredient.amount != null) return formatPillQuantity(ingredient.amount, ingredient.unit);
  return ingredient.refs.length > 1 ? `×${ingredient.refs.length}` : null;
}
