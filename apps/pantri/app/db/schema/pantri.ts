import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { user } from "./auth";
import { createdAtColumn, deletedAtColumn, idColumn, updatedAtColumn } from "./columns";
import { pantries } from "./domain";

/**
 * Canonical recipe JSON shapes. Stored as serialized JSON text columns
 * (sqlite has no native JSON column type in Drizzle for Turso), parsed/
 * validated at the service boundary via `~/lib/recipe-schema`.
 *
 * RecipeIngredient = { name, amount: number|null, unit: string|null, notes?: string }
 * ShoppingIngredient = RecipeIngredient & { purchased: boolean; id: string }
 * RecipeStep = { order: number, text: string }
 *
 * Odd bits are relational rows (`odd_bit_items`), not JSON — see OddBit in recipe-schema.
 */

export const recipes = sqliteTable(
  "recipes",
  {
    id: idColumn(),
    pantryId: text("pantry_id")
      .notNull()
      .references(() => pantries.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    /** Optional plain-text blurb for cook/share/OG; null when unset. */
    description: text("description"),
    link: text("link"),
    /** Cookbook title the recipe comes from, e.g. "Ottolenghi Simple". */
    book: text("book"),
    /** Page in that book, as text so ranges like "96-97" work. */
    page: text("page"),
    servings: integer("servings"),
    ingredients: text("ingredients").notNull().default("[]"),
    steps: text("steps").notNull().default("[]"),
    /** Opaque public share token; null when the recipe is not shared. */
    shareToken: text("share_token"),
    /** Shown at the top of the recipes list (e.g. "Usual suspects"). */
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
    deletedAt: deletedAtColumn(),
  },
  (table) => [uniqueIndex("recipes_share_token_unique").on(table.shareToken)],
);

/**
 * A recipe's chart (see `~/lib/recipe-chart`): the plan the text model made
 * of which ingredients and steps each step combines. `sourceKey` fingerprints
 * the ingredients and steps it was made from; once the recipe is edited the
 * key no longer matches and the next view makes a new chart.
 */
export const recipeCharts = sqliteTable("recipe_charts", {
  recipeId: text("recipe_id")
    .primaryKey()
    .references(() => recipes.id, { onDelete: "cascade" }),
  /** Empty, with an empty plan, while the recipe's first chart is being drawn. */
  sourceKey: text("source_key").notNull(),
  /** RecipeChartPlan as JSON; empty until the first chart is saved. */
  plan: text("plan").notNull(),
  createdAt: createdAtColumn(),
  /**
   * Set while a chart for this source key is being drawn, so a second request for the
   * same chart (a double tap, or opening a chart while an edit redraws it) waits for it
   * instead of asking the model again. See makeRecipeChart.
   */
  pendingKey: text("pending_key"),
  pendingSince: integer("pending_since", { mode: "timestamp_ms" }),
});

export const shoppingRecipes = sqliteTable("shopping_recipes", {
  id: idColumn(),
  pantryId: text("pantry_id")
    .notNull()
    .references(() => pantries.id, { onDelete: "cascade" }),
  sourceRecipeId: text("source_recipe_id").references(() => recipes.id, { onDelete: "set null" }),
  createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  link: text("link"),
  servings: integer("servings"),
  ingredients: text("ingredients").notNull().default("[]"),
  steps: text("steps").notNull().default("[]"),
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
  deletedAt: deletedAtColumn(),
});

/** One ad-hoc shopping item (not from a recipe). Replaces the old `odd_bits` JSON blob. */
export const oddBitItems = sqliteTable(
  "odd_bit_items",
  {
    id: idColumn(),
    pantryId: text("pantry_id")
      .notNull()
      .references(() => pantries.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    amount: real("amount"),
    unit: text("unit"),
    notes: text("notes"),
    purchased: integer("purchased", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [index("odd_bit_items_pantry_id_idx").on(table.pantryId)],
);

/**
 * Things bought most shops outside any recipe (see docs/regulars.md). Names only: the
 * amount is decided in the shop. `status` is this shop's state; Start fresh resets it.
 */
export const regularItems = sqliteTable(
  "regular_items",
  {
    id: idColumn(),
    pantryId: text("pantry_id")
      .notNull()
      .references(() => pantries.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    frequency: text("frequency", { enum: ["every", "sometimes"] })
      .notNull()
      .default("every"),
    status: text("status", { enum: ["needed", "maybe", "skipped", "bought"] })
      .notNull()
      .default("needed"),
    lastBoughtAt: integer("last_bought_at", { mode: "timestamp_ms" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [index("regular_items_pantry_id_idx").on(table.pantryId)],
);

export const ingredientCategories = sqliteTable(
  "ingredient_categories",
  {
    id: idColumn(),
    pantryId: text("pantry_id")
      .notNull()
      .references(() => pantries.id, { onDelete: "cascade" }),
    canonicalName: text("canonical_name").notNull(),
    section: text("section").notNull(),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
  },
  (table) => [
    uniqueIndex("ingredient_categories_pantry_canonical_unique").on(
      table.pantryId,
      table.canonicalName,
    ),
  ],
);

export const recipePhotos = sqliteTable("recipe_photos", {
  id: idColumn(),
  pantryId: text("pantry_id")
    .notNull()
    .references(() => pantries.id, { onDelete: "cascade" }),
  recipeId: text("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
  r2Key: text("r2_key").notNull(),
  /** "page": a photo of the recipe itself (import, original). "dish": the cooked dish, the recipe's cover. */
  kind: text("kind", { enum: ["page", "dish"] })
    .notNull()
    .default("page"),
  createdByUserId: text("created_by_user_id")
    .notNull()
    .references(() => user.id),
  createdAt: createdAtColumn(),
  updatedAt: updatedAtColumn(),
});
