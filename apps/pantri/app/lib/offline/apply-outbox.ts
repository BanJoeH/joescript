import { getCanonicalIngredientName } from "~/lib/ingredient-name";
import type { ShoppingSection } from "~/lib/ingredient-sections";
import { type OutboxEntry, type ShoppingSnapshot, withRegularsDefaults } from "~/lib/offline/types";
import {
  ensureShoppingIngredientIds,
  type OddBit,
  parseShoppingIngredientsJson,
  type ShoppingIngredient,
} from "~/lib/recipe-schema";
import {
  freshStart,
  isRegularFrequency,
  isRegularStatus,
  isRegularsIntent,
  type Regular,
  setRegularsPurchasedByName,
  withFrequency,
  withStatus,
} from "~/lib/regulars";

function parseAmount(raw: string | undefined) {
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function setIngredientPurchased(
  ingredients: ShoppingIngredient[],
  ingredientId: string,
  purchased: boolean,
) {
  return ingredients.map((ingredient) =>
    ingredient.id === ingredientId ? { ...ingredient, purchased } : ingredient,
  );
}

function setPurchasedByName(ingredients: ShoppingIngredient[], name: string, purchased: boolean) {
  return ingredients.map((ingredient) =>
    getCanonicalIngredientName(ingredient.name) === getCanonicalIngredientName(name)
      ? { ...ingredient, purchased }
      : ingredient,
  );
}

/** Apply FIFO outbox intents onto a snapshot for offline display / hydrate. */
export function applyOutboxToSnapshot(
  stored: ShoppingSnapshot,
  entries: OutboxEntry[],
): ShoppingSnapshot {
  const snapshot = withRegularsDefaults(stored);
  let shoppingRecipes = snapshot.shoppingRecipes.map((recipe) => ({
    ...recipe,
    ingredients: recipe.ingredients.map((ingredient) => ({ ...ingredient })),
  }));
  let oddBits = snapshot.oddBits.map((bit) => ({ ...bit }));
  let categoryOverrides = { ...snapshot.categoryOverrides };
  let regulars = snapshot.regulars.map((item) => ({ ...item }));
  let regularsFreshStartAt = snapshot.regularsFreshStartAt;

  for (const entry of entries) {
    if (entry.status === "failed") continue;
    const intent = entry.fields.intent ?? "";

    if (intent === "toggle-ingredient") {
      const recipeId = entry.fields.shoppingRecipeId ?? "";
      const ingredientId = entry.fields.ingredientId ?? "";
      const purchased = entry.fields.purchased === "true";
      shoppingRecipes = shoppingRecipes.map((recipe) =>
        recipe.id !== recipeId
          ? recipe
          : {
              ...recipe,
              ingredients: setIngredientPurchased(recipe.ingredients, ingredientId, purchased),
            },
      );
      continue;
    }

    if (intent === "remove-recipe") {
      const recipeId = entry.fields.shoppingRecipeId ?? "";
      shoppingRecipes = shoppingRecipes.filter((recipe) => recipe.id !== recipeId);
      continue;
    }

    if (intent === "clear-recipe-purchased") {
      const recipeId = entry.fields.shoppingRecipeId ?? "";
      shoppingRecipes = shoppingRecipes.map((recipe) =>
        recipe.id !== recipeId
          ? recipe
          : {
              ...recipe,
              ingredients: recipe.ingredients.map((ingredient) =>
                ingredient.purchased ? { ...ingredient, purchased: false } : ingredient,
              ),
            },
      );
      continue;
    }

    if (intent === "add-from-recipe") {
      const id = (entry.fields.id ?? "").trim();
      const name = (entry.fields.name ?? "").trim();
      if (!id || !name) continue;
      if (shoppingRecipes.some((recipe) => recipe.id === id)) continue;
      const parsed = parseShoppingIngredientsJson(entry.fields.ingredients);
      const { ingredients } = ensureShoppingIngredientIds(parsed);
      const servingsRaw = (entry.fields.servings ?? "").trim();
      const servings = servingsRaw ? Number(servingsRaw) : null;
      const createdAt = new Date(entry.createdAt).toISOString();
      shoppingRecipes = [
        ...shoppingRecipes,
        {
          id,
          pantryId: snapshot.pantryId,
          sourceRecipeId: (entry.fields.recipeId ?? "").trim() || null,
          name,
          link: (entry.fields.link ?? "").trim() || null,
          servings: Number.isFinite(servings) ? servings : null,
          ingredients,
          createdAt,
          updatedAt: createdAt,
        },
      ];
      continue;
    }

    if (intent === "add-odd-bit") {
      const id = (entry.fields.id ?? entry.fields.clientPendingId ?? "").trim();
      const name = (entry.fields.name ?? "").trim();
      if (!id || !name) continue;
      if (oddBits.some((bit) => bit.id === id)) continue;
      const bit: OddBit = {
        id,
        name,
        amount: parseAmount(entry.fields.amount),
        unit: entry.fields.unit?.trim() ? entry.fields.unit.trim() : null,
        purchased: false,
      };
      oddBits = [...oddBits, bit];
      continue;
    }

    if (intent === "toggle-odd-bit") {
      const id = entry.fields.id ?? "";
      const purchased = entry.fields.purchased === "true";
      oddBits = oddBits.map((bit) => (bit.id === id ? { ...bit, purchased } : bit));
      continue;
    }

    if (intent === "remove-odd-bit") {
      const id = entry.fields.id ?? "";
      oddBits = oddBits.filter((bit) => bit.id !== id);
      continue;
    }

    if (intent === "clear-odd-bits-purchased") {
      oddBits = oddBits.map((bit) => (bit.purchased ? { ...bit, purchased: false } : bit));
      continue;
    }

    if (isRegularsIntent(intent)) {
      ({ regulars, regularsFreshStartAt } = applyRegularsIntent(
        { regulars, regularsFreshStartAt },
        entry,
      ));
      continue;
    }

    if (intent === "toggle") {
      const name = entry.fields.name ?? "";
      const purchased = entry.fields.purchased === "true";
      regulars = setRegularsPurchasedByName(regulars, name, purchased, entry.createdAt);
      shoppingRecipes = shoppingRecipes.map((recipe) => ({
        ...recipe,
        ingredients: setPurchasedByName(recipe.ingredients, name, purchased),
      }));
      oddBits = oddBits.map((bit) =>
        getCanonicalIngredientName(bit.name) === getCanonicalIngredientName(name)
          ? { ...bit, purchased }
          : bit,
      );
      continue;
    }

    if (intent === "set-category") {
      const name = entry.fields.name ?? "";
      const section = entry.fields.section as ShoppingSection | undefined;
      if (!name || !section) continue;
      categoryOverrides = {
        ...categoryOverrides,
        [getCanonicalIngredientName(name)]: section,
      };
      continue;
    }

    if (intent === "clear-all-purchased") {
      shoppingRecipes = shoppingRecipes.map((recipe) => ({
        ...recipe,
        ingredients: recipe.ingredients.map((ingredient) =>
          ingredient.purchased ? { ...ingredient, purchased: false } : ingredient,
        ),
      }));
      oddBits = oddBits.map((bit) => (bit.purchased ? { ...bit, purchased: false } : bit));
      regulars = regulars.map((item) =>
        item.status === "bought" ? withStatus(item, "needed", entry.createdAt) : item,
      );
    }
  }

  return {
    ...snapshot,
    shoppingRecipes,
    oddBits,
    categoryOverrides,
    regulars,
    regularsFreshStartAt,
  };
}

type RegularsView = { regulars: Regular[]; regularsFreshStartAt: number | null };

/** The Regulars intents (docs/regulars.md), applied as the server would. */
function applyRegularsIntent(view: RegularsView, entry: OutboxEntry): RegularsView {
  const { fields } = entry;
  const id = (fields.id ?? "").trim();
  const update = (change: (item: Regular) => Regular): RegularsView => ({
    ...view,
    regulars: view.regulars.map((item) => (item.id === id ? change(item) : item)),
  });

  switch (fields.intent) {
    case "add-regular": {
      const name = (fields.name ?? "").trim();
      if (!id || !name || view.regulars.some((item) => item.id === id)) return view;
      const frequency = isRegularFrequency(fields.frequency) ? fields.frequency : "every";
      return {
        ...view,
        regulars: [...view.regulars, { id, name, frequency, status: "needed", lastBoughtAt: null }],
      };
    }
    case "remove-regular":
      return { ...view, regulars: view.regulars.filter((item) => item.id !== id) };
    case "set-regular-status": {
      const status = fields.status;
      if (!isRegularStatus(status)) return view;
      return update((item) => withStatus(item, status, entry.createdAt));
    }
    case "set-regular-frequency": {
      const frequency = fields.frequency;
      if (!isRegularFrequency(frequency)) return view;
      return update((item) => withFrequency(item, frequency));
    }
    case "regulars-fresh-start": {
      const at = Number(fields.at);
      return {
        regulars: freshStart(view.regulars),
        regularsFreshStartAt: Number.isFinite(at) && at > 0 ? at : entry.createdAt,
      };
    }
    case "restore-regulars": {
      let statuses: Record<string, unknown> = {};
      try {
        statuses = JSON.parse(fields.statuses ?? "{}");
      } catch {
        return view;
      }
      const previousAt = Number(fields.freshStartAt);
      return {
        regulars: view.regulars.map((item) => {
          const status = statuses[item.id];
          return isRegularStatus(status) && status !== item.status ? { ...item, status } : item;
        }),
        regularsFreshStartAt:
          fields.freshStartAt && Number.isFinite(previousAt) ? previousAt : null,
      };
    }
    default:
      // copy-regulars-from-recipe: the server picks the names; they arrive with the next pull.
      return view;
  }
}
