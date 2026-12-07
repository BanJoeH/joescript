import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { recipes } from "~/db/schema";
import { getPantriEnv } from "~/lib/context.server";
import {
  RECIPE_BOOK_MAX_LENGTH,
  RECIPE_DESCRIPTION_MAX_LENGTH,
  RECIPE_PAGE_MAX_LENGTH,
} from "~/lib/recipe-limits";
import {
  parseRecipeIngredientsJson,
  parseRecipeStepsJson,
  type RecipeIngredient,
  type RecipeStep,
  recipeIngredientsSchema,
  recipeStepsSchema,
  serializeRecipeIngredients,
  serializeRecipeSteps,
} from "~/lib/recipe-schema";
import {
  buildShareOgImageUrl,
  buildShareUrl,
  deleteSharedRecipe,
  newShareToken,
  putSharedRecipe,
  toSharedRecipePayload,
} from "~/lib/recipe-share";
import { deleteRecipePhotos, findRecipeCover, listRecipeCoverIds } from "~/services/photos.service";
import type { PantriContext } from "~/services/types";
import { newId } from "~/services/types";

export { RECIPE_DESCRIPTION_MAX_LENGTH };

const recipeInput = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().max(RECIPE_DESCRIPTION_MAX_LENGTH).optional(),
  link: z.string().trim().min(1).optional(),
  book: z.string().trim().max(RECIPE_BOOK_MAX_LENGTH).optional(),
  page: z.string().trim().max(RECIPE_PAGE_MAX_LENGTH).optional(),
  servings: z.number().int().positive().optional(),
  ingredients: recipeIngredientsSchema,
  steps: recipeStepsSchema,
});

export type RecipeInput = z.input<typeof recipeInput>;

const recipeSourceInput = z.object({
  name: z.string().trim().min(1),
  book: z.string().trim().max(RECIPE_BOOK_MAX_LENGTH).optional(),
  page: z.string().trim().max(RECIPE_PAGE_MAX_LENGTH).optional(),
});

export type RecipeSourceInput = z.input<typeof recipeSourceInput>;

export type RecipeRecord = {
  id: string;
  pantryId: string;
  createdByUserId: string | null;
  name: string;
  description: string | null;
  link: string | null;
  /** Cookbook title; null when unset. */
  book: string | null;
  /** Page in the cookbook; null when unset. */
  page: string | null;
  servings: number | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  shareToken: string | null;
  /** Shown at the top of the recipes list. */
  pinned: boolean;
  /** The cover (dish) photo's id. Only `list()` fills it in; older offline copies lack it. */
  coverPhotoId?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toRecord(row: typeof recipes.$inferSelect): RecipeRecord {
  return {
    id: row.id,
    pantryId: row.pantryId,
    createdByUserId: row.createdByUserId,
    name: row.name,
    description: row.description,
    link: row.link,
    book: row.book,
    page: row.page,
    servings: row.servings,
    ingredients: parseRecipeIngredientsJson(row.ingredients),
    steps: parseRecipeStepsJson(row.steps),
    shareToken: row.shareToken,
    pinned: row.pinned,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createRecipesService({
  db,
  userId,
  pantryId,
  recipeShares,
  photosBucket,
}: PantriContext) {
  const scope = and(eq(recipes.pantryId, pantryId), isNull(recipes.deletedAt));

  async function writeSharePayload(record: RecipeRecord, token: string) {
    const cover = await findRecipeCover(db, pantryId, record.id);
    await putSharedRecipe(
      recipeShares,
      token,
      toSharedRecipePayload({
        name: record.name,
        description: record.description,
        link: record.link,
        book: record.book,
        page: record.page,
        servings: record.servings,
        ingredients: record.ingredients,
        steps: record.steps,
        updatedAt: record.updatedAt,
        coverKey: cover?.r2Key ?? null,
      }),
    );
  }

  return {
    async list(): Promise<RecipeRecord[]> {
      const [rows, covers] = await Promise.all([
        db.select().from(recipes).where(scope).orderBy(asc(recipes.name)),
        listRecipeCoverIds(db, pantryId),
      ]);
      return rows.map((row) => ({ ...toRecord(row), coverPhotoId: covers.get(row.id) ?? null }));
    },

    /** Cookbook titles used in this pantry, for suggestions in the form. */
    async listBooks(): Promise<string[]> {
      const rows = await db
        .selectDistinct({ book: recipes.book })
        .from(recipes)
        .where(and(scope, isNotNull(recipes.book)))
        .orderBy(asc(recipes.book));
      return rows.flatMap((row) => (row.book ? [row.book] : []));
    },

    async get(recipeId: string): Promise<RecipeRecord | null> {
      const [row] = await db
        .select()
        .from(recipes)
        .where(and(eq(recipes.id, recipeId), scope))
        .limit(1);

      return row ? toRecord(row) : null;
    },

    async create(input: RecipeInput): Promise<RecipeRecord> {
      const data = recipeInput.parse(input);
      const id = newId();
      const now = new Date();

      await db.insert(recipes).values({
        id,
        pantryId,
        createdByUserId: userId,
        name: data.name,
        description: data.description || null,
        link: data.link ?? null,
        book: data.book || null,
        page: data.page || null,
        servings: data.servings ?? null,
        ingredients: serializeRecipeIngredients(data.ingredients),
        steps: serializeRecipeSteps(data.steps),
        createdAt: now,
        updatedAt: now,
      });

      const record = await this.get(id);
      if (!record) throw new Error("Failed to create recipe");
      return record;
    },

    async update(recipeId: string, input: RecipeInput): Promise<RecipeRecord> {
      const data = recipeInput.parse(input);

      await db
        .update(recipes)
        .set({
          name: data.name,
          description: data.description || null,
          link: data.link ?? null,
          book: data.book || null,
          page: data.page || null,
          servings: data.servings ?? null,
          ingredients: serializeRecipeIngredients(data.ingredients),
          steps: serializeRecipeSteps(data.steps),
          updatedAt: new Date(),
        })
        .where(and(eq(recipes.id, recipeId), scope));

      const record = await this.get(recipeId);
      if (!record) throw new Error("Recipe not found");
      await this.publishShare(recipeId);
      return record;
    },

    /** Set just the name and cookbook source (the one-off tidy of names like "Dal (Book p. 97)"). */
    async setSource(recipeId: string, input: RecipeSourceInput): Promise<RecipeRecord> {
      const data = recipeSourceInput.parse(input);
      await db
        .update(recipes)
        .set({
          name: data.name,
          book: data.book || null,
          page: data.page || null,
          updatedAt: new Date(),
        })
        .where(and(eq(recipes.id, recipeId), scope));
      const record = await this.get(recipeId);
      if (!record) throw new Error("Recipe not found");
      await this.publishShare(recipeId);
      return record;
    },

    async remove(recipeId: string): Promise<boolean> {
      const record = await this.get(recipeId);
      if (!record) return false;

      if (record.shareToken) {
        await deleteSharedRecipe(recipeShares, record.shareToken);
      }

      await db
        .update(recipes)
        .set({
          deletedAt: new Date(),
          updatedAt: new Date(),
          shareToken: null,
        })
        .where(eq(recipes.id, recipeId));

      await deleteRecipePhotos(db, photosBucket, pantryId, recipeId);

      return true;
    },

    async ensureShare(
      recipeId: string,
    ): Promise<{ url: string; token: string; ogImageUrl: string }> {
      const record = await this.get(recipeId);
      if (!record) throw new Error("Recipe not found");

      let token = record.shareToken;
      if (!token) {
        token = newShareToken();
        await db
          .update(recipes)
          .set({ shareToken: token, updatedAt: new Date() })
          .where(and(eq(recipes.id, recipeId), scope));
      }

      const latest = (await this.get(recipeId)) ?? record;
      await writeSharePayload(latest, token);

      const { BETTER_AUTH_URL } = getPantriEnv();
      const updatedAtIso = latest.updatedAt.toISOString();
      return {
        url: buildShareUrl(BETTER_AUTH_URL, token),
        token,
        ogImageUrl: buildShareOgImageUrl(BETTER_AUTH_URL, token, updatedAtIso),
      };
    },

    async publishShare(recipeId: string): Promise<boolean> {
      const record = await this.get(recipeId);
      if (!record?.shareToken) return false;
      await writeSharePayload(record, record.shareToken);
      return true;
    },

    /**
     * The cover photo changed: counts as a change to the recipe, so the shared copy and
     * its preview image (both versioned by updatedAt) pick up the new photo.
     */
    async coverChanged(recipeId: string): Promise<void> {
      await db
        .update(recipes)
        .set({ updatedAt: new Date() })
        .where(and(eq(recipes.id, recipeId), scope));
      await this.publishShare(recipeId);
    },

    async unshare(recipeId: string): Promise<boolean> {
      const record = await this.get(recipeId);
      if (!record) return false;
      if (!record.shareToken) return false;

      await deleteSharedRecipe(recipeShares, record.shareToken);
      await db
        .update(recipes)
        .set({ shareToken: null, updatedAt: new Date() })
        .where(and(eq(recipes.id, recipeId), scope));

      return true;
    },

    /**
     * Pin or unpin a recipe. Leaves updatedAt alone: pinning is list
     * organisation, not a change to the recipe (or its shared copy).
     */
    async setPinned(recipeId: string, pinned: boolean): Promise<boolean> {
      const updated = await db
        .update(recipes)
        // Keep updated_at as it is ($onUpdate would otherwise bump it).
        .set({ pinned, updatedAt: sql`${recipes.updatedAt}` })
        .where(and(eq(recipes.id, recipeId), scope))
        .returning({ id: recipes.id });
      return updated.length > 0;
    },
  };
}

export type RecipesService = ReturnType<typeof createRecipesService>;
