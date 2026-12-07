import { getPantriEnv, getWorkerEnv } from "~/lib/context.server";
import { getOptionalString, getString } from "~/lib/forms.server";
import { needsSourceTidy } from "~/lib/recipe-source";
import { requirePantriService } from "~/services";
import { notifyPantryMutation } from "~/services/realtime.server";

import type { Route } from "./+types/pantry.recipes.tidy";

export async function loader({ request, params }: Route.LoaderArgs) {
  const { pantri, pantryId } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const [recipes, books] = await Promise.all([pantri.recipes.list(), pantri.recipes.listBooks()]);
  const candidates = recipes.flatMap((recipe) => {
    const suggestion = needsSourceTidy(recipe);
    return suggestion ? [{ id: recipe.id, name: recipe.name, suggestion }] : [];
  });
  return { pantryId, candidates, books };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { pantri, context } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const formData = await request.formData();
  const recipeId = getString(formData, "recipeId");
  const name = getString(formData, "name").trim();
  if (!name) return { recipeId, error: "Give the recipe a name." };

  try {
    const recipe = await pantri.recipes.setSource(recipeId, {
      name,
      book: getOptionalString(formData, "book"),
      page: getOptionalString(formData, "page"),
    });
    await notifyPantryMutation(context, getWorkerEnv());
    return { saved: recipe.name, recipeId };
  } catch (error) {
    return {
      recipeId,
      error: error instanceof Error ? error.message : "Could not update the recipe.",
    };
  }
}
