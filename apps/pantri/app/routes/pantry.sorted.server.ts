import { getPantriEnv, getWorkerEnv } from "~/lib/context.server";
import { getString } from "~/lib/forms.server";
import { groupBySection, type ShoppingSection } from "~/lib/ingredient-sections";
import { aggregateIngredients } from "~/lib/shopping-aggregation";
import { shoppingLines } from "~/lib/shopping-week";
import { requirePantriService } from "~/services";
import { notifyPantryMutation } from "~/services/realtime.server";

import type { Route } from "./+types/pantry.sorted";

export async function loader({ request, params }: Route.LoaderArgs) {
  const { pantri, pantryId } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const [shoppingRecipes, oddBits, regulars, overrides] = await Promise.all([
    pantri.shopping.list(),
    pantri.oddBits.list(),
    pantri.regulars.list(),
    pantri.categories.getOverrides(),
  ]);

  const lines = shoppingLines(shoppingRecipes, oddBits, regulars.items);

  const aggregated = aggregateIngredients(lines);
  const sections = groupBySection(aggregated, (item) => item.name, overrides);

  return {
    sections,
    pantryId,
    shoppingRecipes,
    oddBits,
    regulars,
    categoryOverrides: overrides,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { pantri, context } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const formData = await request.formData();
  const intent = getString(formData, "intent");

  if (intent === "set-category") {
    try {
      await pantri.categories.set({
        name: getString(formData, "name"),
        section: getString(formData, "section") as ShoppingSection,
      });
      await notifyPantryMutation(context, getWorkerEnv());
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not update category." };
    }
    return { ok: true as const };
  }

  if (intent === "toggle") {
    const name = getString(formData, "name");
    const purchased = getString(formData, "purchased") === "true";

    try {
      await Promise.all([
        pantri.shopping.setPurchasedByName(name, purchased),
        pantri.oddBits.setPurchasedByName(name, purchased),
        pantri.regulars.setPurchasedByName(name, purchased),
      ]);
      await notifyPantryMutation(context, getWorkerEnv());
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not update ingredient." };
    }
    return { ok: true as const };
  }

  if (intent === "clear-all-purchased") {
    try {
      await Promise.all([
        pantri.shopping.clearAllPurchased(),
        pantri.oddBits.clearAllPurchased(),
        pantri.regulars.clearBought(),
      ]);
      await notifyPantryMutation(context, getWorkerEnv());
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not clear checked items." };
    }
    return { ok: true as const };
  }

  return { error: "Unknown action." };
}
