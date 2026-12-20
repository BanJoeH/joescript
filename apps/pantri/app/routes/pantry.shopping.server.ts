import { getPantriEnv, getWorkerEnv } from "~/lib/context.server";
import { getOptionalString, getString } from "~/lib/forms.server";
import {
  ensureShoppingIngredientIds,
  parseShoppingIngredients,
  type ShoppingIngredient,
} from "~/lib/recipe-schema";
import { isRegularFrequency, isRegularStatus } from "~/lib/regulars";
import { requirePantriService } from "~/services";
import { notifyPantryMutation } from "~/services/realtime.server";

import type { Route } from "./+types/pantry.shopping";

export async function action({ request, params }: Route.ActionArgs) {
  const { pantri, context } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const formData = await request.formData();
  const intent = getString(formData, "intent");

  async function notify() {
    await notifyPantryMutation(context, getWorkerEnv());
  }

  try {
    if (intent === "add-from-recipe") {
      const clientId = getOptionalString(formData, "id") ?? undefined;
      const ingredientsRaw = getOptionalString(formData, "ingredients");
      let ingredients: ShoppingIngredient[] | undefined;
      if (ingredientsRaw) {
        try {
          ingredients = ensureShoppingIngredientIds(
            parseShoppingIngredients(JSON.parse(ingredientsRaw)),
          ).ingredients;
        } catch {
          ingredients = undefined;
        }
      }
      const shoppingRecipe = await pantri.shopping.addFromRecipe(getString(formData, "recipeId"), {
        id: clientId,
        ingredients,
      });
      await notify();
      return { ok: true as const, added: shoppingRecipe.name };
    }

    if (intent === "toggle-ingredient") {
      await pantri.shopping.toggleIngredientPurchased(
        getString(formData, "shoppingRecipeId"),
        getString(formData, "ingredientId"),
        getString(formData, "purchased") === "true",
      );
      await notify();
      return { ok: true as const };
    }

    if (intent === "remove-recipe") {
      await pantri.shopping.remove(getString(formData, "shoppingRecipeId"));
      await notify();
      return { ok: true as const };
    }

    if (intent === "add-odd-bit") {
      const oddBit = await pantri.oddBits.add({
        id: getOptionalString(formData, "id") ?? undefined,
        name: getString(formData, "name"),
        amount: (() => {
          const raw = getOptionalString(formData, "amount");
          return raw ? Number(raw) : null;
        })(),
        unit: getOptionalString(formData, "unit") ?? null,
        notes: getOptionalString(formData, "notes"),
      });
      await notify();
      return { ok: true as const, oddBit };
    }

    if (intent === "toggle-odd-bit") {
      await pantri.oddBits.togglePurchased(
        getString(formData, "id"),
        getString(formData, "purchased") === "true",
      );
      await notify();
      return { ok: true as const };
    }

    if (intent === "remove-odd-bit") {
      await pantri.oddBits.remove(getString(formData, "id"));
      await notify();
      return { ok: true as const };
    }

    if (intent === "clear-recipe-purchased") {
      await pantri.shopping.clearPurchasedInRecipe(getString(formData, "shoppingRecipeId"));
      await notify();
      return { ok: true as const };
    }

    if (intent === "clear-odd-bits-purchased") {
      await pantri.oddBits.clearAllPurchased();
      await notify();
      return { ok: true as const };
    }

    if (intent === "add-regular") {
      const frequency = getOptionalString(formData, "frequency");
      const regular = await pantri.regulars.add({
        id: getOptionalString(formData, "id") ?? undefined,
        name: getString(formData, "name"),
        frequency: isRegularFrequency(frequency) ? frequency : "every",
      });
      await notify();
      return { ok: true as const, regular };
    }

    if (intent === "remove-regular") {
      await pantri.regulars.remove(getString(formData, "id"));
      await notify();
      return { ok: true as const };
    }

    if (intent === "set-regular-status") {
      const status = getString(formData, "status");
      if (!isRegularStatus(status)) return { error: "Unknown status." };
      await pantri.regulars.setStatus(getString(formData, "id"), status);
      await notify();
      return { ok: true as const };
    }

    if (intent === "set-regular-frequency") {
      const frequency = getString(formData, "frequency");
      if (!isRegularFrequency(frequency)) return { error: "Unknown frequency." };
      await pantri.regulars.setFrequency(getString(formData, "id"), frequency);
      await notify();
      return { ok: true as const };
    }

    if (intent === "regulars-fresh-start") {
      // The phone's time, so a Start fresh queued offline keeps when it was pressed.
      const at = Number(getOptionalString(formData, "at"));
      const now = Date.now();
      await pantri.regulars.freshStart(
        new Date(Number.isFinite(at) && at > 0 && at <= now ? at : now),
      );
      await notify();
      return { ok: true as const };
    }

    if (intent === "restore-regulars") {
      const freshStartAt = getOptionalString(formData, "freshStartAt");
      await pantri.regulars.restore({
        statuses: JSON.parse(getString(formData, "statuses")),
        freshStartAt: freshStartAt ? Number(freshStartAt) : null,
      });
      await notify();
      return { ok: true as const };
    }

    if (intent === "copy-regulars-from-recipe") {
      const copied = await pantri.regulars.copyFromRecipe(getString(formData, "recipeId"));
      await notify();
      return { ok: true as const, copied };
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Something went wrong." };
  }

  return { error: "Unknown action." };
}
