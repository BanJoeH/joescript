import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { pantries, recipes, regularItems } from "~/db/schema";
import { getCanonicalIngredientName } from "~/lib/ingredient-name";
import { parseRecipeIngredientsJson } from "~/lib/recipe-schema";
import {
  freshStatus,
  newRegularNames,
  REGULAR_FREQUENCIES,
  REGULAR_STATUSES,
  type Regular,
  type RegularFrequency,
  type RegularStatus,
  withFrequency,
  withStatus,
} from "~/lib/regulars";
import type { PantriContext } from "~/services/types";

export type RegularsState = {
  items: Regular[];
  /** When Start fresh was last pressed, in ms since the epoch. */
  freshStartAt: number | null;
};

export const addRegularInput = z.object({
  /** Client-generated UUID; when set, the add is idempotent on replay. */
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1),
  frequency: z.enum(REGULAR_FREQUENCIES).default("every"),
});

export type AddRegularInput = z.input<typeof addRegularInput>;

const restoreInput = z.object({
  statuses: z.record(z.string(), z.enum(REGULAR_STATUSES)),
  freshStartAt: z.number().finite().nullable(),
});

function rowToRegular(row: typeof regularItems.$inferSelect): Regular {
  return {
    id: row.id,
    name: row.name,
    frequency: row.frequency,
    status: row.status,
    lastBoughtAt: row.lastBoughtAt ? row.lastBoughtAt.getTime() : null,
  };
}

export function createRegularsService({ db, pantryId }: PantriContext) {
  const inPantry = (id: string) =>
    and(eq(regularItems.id, id), eq(regularItems.pantryId, pantryId));

  async function find(id: string): Promise<Regular | null> {
    const [row] = await db.select().from(regularItems).where(inPantry(id)).limit(1);
    return row ? rowToRegular(row) : null;
  }

  async function save(before: Regular, after: Regular) {
    if (before === after) return;
    await db
      .update(regularItems)
      .set({
        frequency: after.frequency,
        status: after.status,
        lastBoughtAt: after.lastBoughtAt != null ? new Date(after.lastBoughtAt) : null,
        updatedAt: new Date(),
      })
      .where(inPantry(after.id));
  }

  return {
    async list(): Promise<RegularsState> {
      const [rows, [pantry]] = await Promise.all([
        db
          .select()
          .from(regularItems)
          .where(eq(regularItems.pantryId, pantryId))
          .orderBy(asc(regularItems.createdAt), asc(regularItems.id)),
        db
          .select({ freshStartAt: pantries.regularsFreshStartAt })
          .from(pantries)
          .where(eq(pantries.id, pantryId))
          .limit(1),
      ]);
      return {
        items: rows.map(rowToRegular),
        freshStartAt: pantry?.freshStartAt ? pantry.freshStartAt.getTime() : null,
      };
    },

    async add(input: AddRegularInput): Promise<Regular> {
      const data = addRegularInput.parse(input);
      if (data.id) {
        const existing = await find(data.id);
        if (existing) return existing;
      }
      const now = new Date();
      const [row] = await db
        .insert(regularItems)
        .values({
          ...(data.id ? { id: data.id } : {}),
          pantryId,
          name: data.name,
          frequency: data.frequency,
          // Added mid-shop or while planning: on the list this time either way.
          status: "needed",
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning();
      if (row) return rowToRegular(row);
      if (data.id) {
        const existing = await find(data.id);
        if (existing) return existing;
      }
      throw new Error("Failed to add regular");
    },

    /** Removing one that's already gone (another phone got there first) is fine. */
    async remove(id: string): Promise<void> {
      await db.delete(regularItems).where(inPantry(id));
    },

    async setStatus(id: string, status: RegularStatus): Promise<void> {
      const item = await find(id);
      if (!item) return;
      await save(item, withStatus(item, status, Date.now()));
    },

    async setFrequency(id: string, frequency: RegularFrequency): Promise<void> {
      const item = await find(id);
      if (!item) return;
      await save(item, withFrequency(item, frequency));
    },

    /** Every item back to how it starts a shop. */
    async freshStart(at = new Date()): Promise<void> {
      await Promise.all([
        ...REGULAR_FREQUENCIES.map((frequency) =>
          db
            .update(regularItems)
            .set({ status: freshStatus(frequency), updatedAt: at })
            .where(and(eq(regularItems.pantryId, pantryId), eq(regularItems.frequency, frequency))),
        ),
        db.update(pantries).set({ regularsFreshStartAt: at }).where(eq(pantries.id, pantryId)),
      ]);
    },

    /** Undo for Start fresh: put back each item's state and the previous fresh-start time. */
    async restore(input: z.input<typeof restoreInput>): Promise<void> {
      const data = restoreInput.parse(input);
      const now = new Date();
      await Promise.all([
        ...Object.entries(data.statuses).map(([id, status]) =>
          db.update(regularItems).set({ status, updatedAt: now }).where(inPantry(id)),
        ),
        db
          .update(pantries)
          .set({
            regularsFreshStartAt: data.freshStartAt != null ? new Date(data.freshStartAt) : null,
          })
          .where(eq(pantries.id, pantryId)),
      ]);
    },

    /** The in-shop tick by name: see setRegularsPurchasedByName. */
    async setPurchasedByName(name: string, purchased: boolean): Promise<boolean> {
      const canonical = getCanonicalIngredientName(name);
      const { items } = await this.list();
      const from: RegularStatus = purchased ? "needed" : "bought";
      const to: RegularStatus = purchased ? "bought" : "needed";
      const matches = items.filter(
        (item) => item.status === from && getCanonicalIngredientName(item.name) === canonical,
      );
      if (matches.length === 0) return false;
      const now = Date.now();
      await Promise.all(matches.map((item) => save(item, withStatus(item, to, now))));
      return true;
    },

    /** In-shop Untick all: bought regulars back to needed. */
    async clearBought(): Promise<void> {
      await db
        .update(regularItems)
        .set({ status: "needed", updatedAt: new Date() })
        .where(and(eq(regularItems.pantryId, pantryId), eq(regularItems.status, "bought")));
    },

    /**
     * Copy a recipe's ingredient names in as every-shop regulars (for moving over from a
     * "Usual suspects" recipe). Names already on the list are skipped. The recipe is left alone.
     */
    async copyFromRecipe(recipeId: string): Promise<number> {
      const [recipe] = await db
        .select({ ingredients: recipes.ingredients })
        .from(recipes)
        .where(and(eq(recipes.id, recipeId), eq(recipes.pantryId, pantryId)))
        .limit(1);
      if (!recipe) throw new Error("Recipe not found");
      const { items } = await this.list();
      const names = newRegularNames(
        parseRecipeIngredientsJson(recipe.ingredients).map((ingredient) => ingredient.name),
        items,
      );
      if (names.length === 0) return 0;
      // Spaced a millisecond apart so they list in the recipe's order.
      const start = Date.now();
      await db.insert(regularItems).values(
        names.map((name, index) => ({
          pantryId,
          name,
          frequency: "every" as const,
          status: "needed" as const,
          createdAt: new Date(start + index),
          updatedAt: new Date(start + index),
        })),
      );
      return names.length;
    },
  };
}

export type RegularsService = ReturnType<typeof createRegularsService>;
