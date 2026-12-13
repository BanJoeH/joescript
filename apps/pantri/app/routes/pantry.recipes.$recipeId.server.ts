import { redirect } from "react-router";

import { getPantriEnv, getWorkerEnv } from "~/lib/context.server";
import { getString } from "~/lib/forms.server";
import { pantryPath } from "~/lib/pantry-path";
import { requirePantriService } from "~/services";
import { AiQuotaError, consumeAiUnits } from "~/services/ai-quota.server";
import { notifyPantryMutation } from "~/services/realtime.server";
import {
  CHART_PROMPT_VERSION,
  loadRecipeChart,
  makeRecipeChart,
  RecipeChartError,
} from "~/services/recipe-chart.server";

import type { Route } from "./+types/pantry.recipes.$recipeId";

/**
 * pantri-dev only (PANTRI_RECIPE_CHARTS in wrangler.jsonc): the List / Chart
 * switch on a recipe. Off in production until charts are released.
 */
function recipeChartsEnabled(): boolean {
  return getWorkerEnv().PANTRI_RECIPE_CHARTS === "1";
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { pantri, pantryId, context } = await requirePantriService(
    request,
    getPantriEnv(),
    params.pantryId,
  );
  const recipeId = params.recipeId;

  // Every query starts at once. The page waits only for the recipe and its cover (the top
  // of the page); the original's photos and the menu (for the "on list" count) stream in.
  const photos = pantri.photos
    .listForRecipe(recipeId)
    .then((rows) => rows.map((photo) => ({ id: photo.id })));
  const shopping = Promise.all([pantri.shopping.list(), pantri.oddBits.list()]).then(
    ([shoppingRecipes, oddBits]) => ({ shoppingRecipes, oddBits }),
  );
  // Not left unhandled if the recipe isn't found and they're never handed over.
  photos.catch(() => {});
  shopping.catch(() => {});

  const [recipe, cover] = await Promise.all([
    pantri.recipes.get(recipeId),
    pantri.photos.getCover(recipeId),
  ]);

  if (!recipe) {
    throw new Response("Recipe not found", { status: 404 });
  }

  // Null when charts are off; otherwise the saved chart, if it's up to date.
  const chart = recipeChartsEnabled()
    ? loadRecipeChart(context.db, recipe.id, recipe).then(
        (plan) => ({ plan, version: CHART_PROMPT_VERSION }),
        (error) => {
          console.error("[pantri:chart] load failed", error);
          return { plan: null, version: CHART_PROMPT_VERSION };
        },
      )
    : Promise.resolve(null);

  return {
    recipe,
    pantryId,
    cover: cover ? { id: cover.id } : null,
    photos,
    shopping,
    chart,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { pantri, context } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const formData = await request.formData();
  const intent = getString(formData, "intent");

  if (intent === "make-chart") {
    if (!recipeChartsEnabled()) return { chartError: "Recipe charts aren't available." };
    const recipe = await pantri.recipes.get(params.recipeId);
    if (!recipe) return { chartError: "Recipe not found." };
    try {
      const plan = await makeRecipeChart({
        db: context.db,
        ai: getWorkerEnv().AI,
        recipeId: recipe.id,
        recipe,
        beforeAi: async () => {
          await consumeAiUnits(context.db, context.userId, 1);
        },
      });
      return { chart: plan, chartVersion: CHART_PROMPT_VERSION };
    } catch (error) {
      if (error instanceof RecipeChartError || error instanceof AiQuotaError) {
        return { chartError: error.message };
      }
      console.error("[pantri:chart] make failed", error);
      return { chartError: "Couldn't draw a chart for this recipe. Try again in a moment." };
    }
  }

  if (intent === "add-to-shopping") {
    try {
      const shoppingRecipe = await pantri.shopping.addFromRecipe(params.recipeId);
      await notifyPantryMutation(context, getWorkerEnv());
      return { added: shoppingRecipe.name };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : "Could not add recipe to shopping list.",
      };
    }
  }

  if (intent === "ensure-share") {
    try {
      const { url, ogImageUrl } = await pantri.recipes.ensureShare(params.recipeId);
      await notifyPantryMutation(context, getWorkerEnv());
      return { url, ogImageUrl };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : "Could not create share link.",
      };
    }
  }

  if (intent === "unshare") {
    try {
      await pantri.recipes.unshare(params.recipeId);
      await notifyPantryMutation(context, getWorkerEnv());
      return { unshared: true as const };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : "Could not stop sharing.",
      };
    }
  }

  if (intent === "set-pinned") {
    try {
      const pinned = getString(formData, "pinned") === "true";
      const found = await pantri.recipes.setPinned(params.recipeId, pinned);
      if (!found) return { error: "Recipe not found." };
      await notifyPantryMutation(context, getWorkerEnv());
      return { pinned };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not update pin." };
    }
  }

  if (intent === "add-photos") {
    try {
      const recipe = await pantri.recipes.get(params.recipeId);
      if (!recipe) return { error: "Recipe not found." };
      const files = formData
        .getAll("photos")
        .filter((value): value is File => value instanceof File);
      const uploaded = await pantri.photos.upload(files);
      if (uploaded.length === 0) return { error: "Choose at least one photo." };
      await pantri.photos.attachToRecipe(
        uploaded.map((photo) => photo.id),
        recipe.id,
      );
      return { photosAdded: uploaded.length };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not add photos." };
    }
  }

  if (intent === "set-cover") {
    try {
      const recipe = await pantri.recipes.get(params.recipeId);
      if (!recipe) return { error: "Recipe not found." };
      const file = formData.get("photo");
      if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo." };
      const thumb = formData.get("thumb");
      const cover = await pantri.photos.setCover(
        recipe.id,
        file,
        thumb instanceof File ? thumb : null,
      );
      if (!cover) return { error: "Choose a photo." };
      await pantri.recipes.coverChanged(recipe.id);
      await notifyPantryMutation(context, getWorkerEnv());
      return { coverSet: true as const };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not add the photo." };
    }
  }

  if (intent === "remove-cover") {
    try {
      if (await pantri.photos.removeCover(params.recipeId)) {
        await pantri.recipes.coverChanged(params.recipeId);
      }
      await notifyPantryMutation(context, getWorkerEnv());
      return { coverRemoved: true as const };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not remove the photo." };
    }
  }

  if (intent === "delete") {
    try {
      await pantri.recipes.remove(params.recipeId);
      await notifyPantryMutation(context, getWorkerEnv());
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not delete recipe." };
    }
    throw redirect(pantryPath(context.pantryId, "recipes"));
  }

  return { error: "Unknown action." };
}
