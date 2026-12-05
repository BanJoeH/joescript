import { and, asc, eq, isNull } from "drizzle-orm";

import { recipes, shoppingRecipes } from "~/db/schema";
import { ingredientNamesMatch } from "~/lib/ingredient-name";
import {
  ensureShoppingIngredientIds,
  mergeShoppingIngredients,
  parseRecipeIngredientsJson,
  parseRecipeStepsJson,
  parseShoppingIngredientsJson,
  type ShoppingIngredient,
  serializeRecipeSteps,
  serializeShoppingIngredients,
  toShoppingIngredients,
} from "~/lib/recipe-schema";
import type { PantriContext } from "~/services/types";
import { newId } from "~/services/types";

/** Offline outbox ids come from `crypto.randomUUID()`; reject anything else as a primary key. */
const CLIENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ShoppingRecipeRecord = {
  id: string;
  pantryId: string;
  sourceRecipeId: string | null;
  name: string;
  link: string | null;
  servings: number | null;
  ingredients: ShoppingIngredient[];
  createdAt: Date;
  updatedAt: Date;
};

function toRecord(
  row: typeof shoppingRecipes.$inferSelect,
  ingredients: ShoppingIngredient[],
): ShoppingRecipeRecord {
  return {
    id: row.id,
    pantryId: row.pantryId,
    sourceRecipeId: row.sourceRecipeId,
    name: row.name,
    link: row.link,
    servings: row.servings,
    ingredients,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createShoppingService({ db, userId, pantryId }: PantriContext) {
  const scope = and(eq(shoppingRecipes.pantryId, pantryId), isNull(shoppingRecipes.deletedAt));

  async function hydrate(row: typeof shoppingRecipes.$inferSelect): Promise<ShoppingRecipeRecord> {
    const { ingredients, changed } = ensureShoppingIngredientIds(
      parseShoppingIngredientsJson(row.ingredients),
    );
    if (changed) {
      await db
        .update(shoppingRecipes)
        .set({ ingredients: serializeShoppingIngredients(ingredients), updatedAt: new Date() })
        .where(eq(shoppingRecipes.id, row.id));
    }
    return toRecord(row, ingredients);
  }

  return {
    async list(): Promise<ShoppingRecipeRecord[]> {
      const rows = await db
        .select()
        .from(shoppingRecipes)
        .where(scope)
        .orderBy(asc(shoppingRecipes.name), asc(shoppingRecipes.createdAt));
      const records = await Promise.all(rows.map((row) => hydrate(row)));
      return records.sort((a, b) => {
        const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        if (byName !== 0) return byName;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
    },

    async get(shoppingRecipeId: string): Promise<ShoppingRecipeRecord | null> {
      const [row] = await db
        .select()
        .from(shoppingRecipes)
        .where(and(eq(shoppingRecipes.id, shoppingRecipeId), scope))
        .limit(1);

      return row ? hydrate(row) : null;
    },

    /**
     * Copy a pantry recipe onto the shopping list.
     * Optional `id` / `ingredients` support offline outbox replay (client UUID + stable ingredient ids).
     */
    async addFromRecipe(
      recipeId: string,
      options?: { id?: string; ingredients?: ShoppingIngredient[] },
    ): Promise<ShoppingRecipeRecord> {
      if (options?.id !== undefined && !CLIENT_ID_PATTERN.test(options.id)) {
        throw new Error("Invalid shopping list id.");
      }

      if (options?.id) {
        const existing = await this.get(options.id);
        if (existing) return existing;
      }

      const [recipe] = await db
        .select()
        .from(recipes)
        .where(
          and(eq(recipes.id, recipeId), eq(recipes.pantryId, pantryId), isNull(recipes.deletedAt)),
        )
        .limit(1);

      if (!recipe) {
        throw new Error("Recipe not found");
      }

      const id = options?.id ?? newId();
      const now = new Date();
      const ingredients =
        options?.ingredients && options.ingredients.length > 0
          ? ensureShoppingIngredientIds(options.ingredients).ingredients
          : toShoppingIngredients(parseRecipeIngredientsJson(recipe.ingredients));

      const inserted = await db
        .insert(shoppingRecipes)
        .values({
          id,
          pantryId,
          sourceRecipeId: recipe.id,
          createdByUserId: userId,
          name: recipe.name,
          link: recipe.link,
          servings: recipe.servings,
          ingredients: serializeShoppingIngredients(ingredients),
          steps: serializeRecipeSteps(parseRecipeStepsJson(recipe.steps)),
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: shoppingRecipes.id });

      if (inserted.length === 0 && options?.id) {
        const existing = await this.get(options.id);
        if (existing) return existing;

        // A replayed offline add whose row was since removed in this pantry: the add
        // already happened, so report it as done instead of failing the outbox entry.
        const [removed] = await db
          .select()
          .from(shoppingRecipes)
          .where(and(eq(shoppingRecipes.id, options.id), eq(shoppingRecipes.pantryId, pantryId)))
          .limit(1);
        if (removed) return hydrate(removed);
      }

      const record = await this.get(id);
      if (!record) throw new Error("Failed to add recipe to shopping list");
      return record;
    },

    async countBySourceRecipe(recipeId: string): Promise<number> {
      const rows = await db
        .select({ id: shoppingRecipes.id })
        .from(shoppingRecipes)
        .where(and(eq(shoppingRecipes.sourceRecipeId, recipeId), scope));
      return rows.length;
    },

    async syncFromRecipe(recipeId: string): Promise<number> {
      const [recipe] = await db
        .select()
        .from(recipes)
        .where(
          and(eq(recipes.id, recipeId), eq(recipes.pantryId, pantryId), isNull(recipes.deletedAt)),
        )
        .limit(1);

      if (!recipe) {
        throw new Error("Recipe not found");
      }

      const linked = await db
        .select()
        .from(shoppingRecipes)
        .where(and(eq(shoppingRecipes.sourceRecipeId, recipeId), scope));

      if (linked.length === 0) {
        return 0;
      }

      const nextIngredients = parseRecipeIngredientsJson(recipe.ingredients);
      const stepsJson = serializeRecipeSteps(parseRecipeStepsJson(recipe.steps));
      const updatedAt = new Date();

      for (const row of linked) {
        const { ingredients: previous } = ensureShoppingIngredientIds(
          parseShoppingIngredientsJson(row.ingredients),
        );
        const ingredients = mergeShoppingIngredients(previous, nextIngredients);

        await db
          .update(shoppingRecipes)
          .set({
            name: recipe.name,
            link: recipe.link,
            servings: recipe.servings,
            ingredients: serializeShoppingIngredients(ingredients),
            steps: stepsJson,
            updatedAt,
          })
          .where(eq(shoppingRecipes.id, row.id));
      }

      return linked.length;
    },

    async remove(shoppingRecipeId: string): Promise<boolean> {
      const record = await this.get(shoppingRecipeId);
      if (!record) return false;

      await db
        .update(shoppingRecipes)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(shoppingRecipes.id, shoppingRecipeId));

      return true;
    },

    async toggleIngredientPurchased(
      shoppingRecipeId: string,
      ingredientId: string,
      purchased: boolean,
    ): Promise<ShoppingRecipeRecord> {
      const record = await this.get(shoppingRecipeId);
      if (!record) throw new Error("Shopping recipe not found");

      const match = record.ingredients.some((ingredient) => ingredient.id === ingredientId);
      if (!match) throw new Error("Ingredient not found");

      const ingredients = record.ingredients.map((ingredient) =>
        ingredient.id === ingredientId ? { ...ingredient, purchased } : ingredient,
      );

      const updatedAt = new Date();
      await db
        .update(shoppingRecipes)
        .set({ ingredients: serializeShoppingIngredients(ingredients), updatedAt })
        .where(eq(shoppingRecipes.id, shoppingRecipeId));

      return { ...record, ingredients, updatedAt };
    },

    /** Fan a purchased toggle out across every shopping recipe ingredient with a matching canonical name. Used by the sorted view. */
    async setPurchasedByName(ingredientName: string, purchased: boolean): Promise<boolean> {
      const rows = await this.list();
      const matching = rows.filter((row) =>
        row.ingredients.some((ingredient) => ingredientNamesMatch(ingredient.name, ingredientName)),
      );

      if (matching.length === 0) {
        return false;
      }

      for (const row of matching) {
        const ingredients = row.ingredients.map((ingredient) =>
          ingredientNamesMatch(ingredient.name, ingredientName)
            ? { ...ingredient, purchased }
            : ingredient,
        );

        await db
          .update(shoppingRecipes)
          .set({ ingredients: serializeShoppingIngredients(ingredients), updatedAt: new Date() })
          .where(eq(shoppingRecipes.id, row.id));
      }

      return true;
    },

    async clearPurchasedInRecipe(shoppingRecipeId: string): Promise<boolean> {
      const record = await this.get(shoppingRecipeId);
      if (!record) return false;
      if (!record.ingredients.some((ingredient) => ingredient.purchased)) return false;

      const ingredients = record.ingredients.map((ingredient) =>
        ingredient.purchased ? { ...ingredient, purchased: false } : ingredient,
      );

      await db
        .update(shoppingRecipes)
        .set({ ingredients: serializeShoppingIngredients(ingredients), updatedAt: new Date() })
        .where(eq(shoppingRecipes.id, shoppingRecipeId));

      return true;
    },

    async clearAllPurchased(): Promise<boolean> {
      const rows = await this.list();
      let changed = false;

      for (const row of rows) {
        if (!row.ingredients.some((ingredient) => ingredient.purchased)) continue;
        changed = true;
        const ingredients = row.ingredients.map((ingredient) =>
          ingredient.purchased ? { ...ingredient, purchased: false } : ingredient,
        );
        await db
          .update(shoppingRecipes)
          .set({ ingredients: serializeShoppingIngredients(ingredients), updatedAt: new Date() })
          .where(eq(shoppingRecipes.id, row.id));
      }

      return changed;
    },
  };
}

export type ShoppingService = ReturnType<typeof createShoppingService>;
