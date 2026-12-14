import { waitUntil } from "cloudflare:workers";
import { redirect } from "react-router";

import { getPantriEnv, getWorkerEnv } from "~/lib/context.server";
import { getString } from "~/lib/forms.server";
import { pantryPath } from "~/lib/pantry-path";
import { RecipeUrlError } from "~/lib/recipe-url";
import { requirePantriService } from "~/services";
import { consumeAiUnits } from "~/services/ai-quota.server";
import { extractRecipeFromPhotos, extractRecipeFromUrl } from "~/services/extract.server";
import { PENDING_PHOTO_TTL_MS } from "~/services/photos.service";
import { notifyPantryMutation } from "~/services/realtime.server";

import type { Route } from "./+types/pantry.recipes.add";

export async function loader({ request, params }: Route.LoaderArgs) {
  const { pantri, pantryId } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  // Opportunistic sweep: abandoned import uploads and photos of deleted recipes. It runs
  // after the response (the page doesn't wait for it); uploads it would sweep are left
  // out of the page below.
  waitUntil(
    pantri.photos.purgeStale().catch((error) => {
      console.warn("[pantri:photos] purge failed", error);
    }),
  );
  const cutoff = Date.now() - PENDING_PHOTO_TTL_MS;
  const pendingPhotos = (await pantri.photos.listPending()).filter(
    (photo) => photo.createdAt.getTime() >= cutoff,
  );

  return { pendingPhotos, pantryId, showAiSwitch: aiSwitchEnabled() };
}

/** pantri-dev only: lets a URL import skip schema.org data and use the AI. */
function aiSwitchEnabled(): boolean {
  return getWorkerEnv().PANTRI_URL_IMPORT_AI_SWITCH === "1";
}

export async function action({ request, params }: Route.ActionArgs) {
  const { pantri, context } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const formData = await request.formData();
  const intent = getString(formData, "intent");

  if (intent === "upload") {
    const files = formData.getAll("photos").filter((value): value is File => value instanceof File);

    try {
      await pantri.photos.upload(files);
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not upload photos." };
    }
    return { ok: true as const };
  }

  if (intent === "remove-photo") {
    try {
      await pantri.photos.remove(getString(formData, "photoId"));
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not remove photo." };
    }
    return { ok: true as const };
  }

  if (intent === "extract") {
    const pending = await pantri.photos.listPending();
    if (pending.length === 0) {
      return { error: "Upload at least one photo first." };
    }

    try {
      const env = getWorkerEnv();
      const photoBytes = [];
      for (const photo of pending) {
        const object = await pantri.photos.getObject(photo.id);
        if (!object) {
          console.info("[pantri:extract]", "action:missing-r2-object", { photoId: photo.id });
          continue;
        }
        const bytes = new Uint8Array(await new Response(object.body).arrayBuffer());
        console.info("[pantri:extract]", "action:loaded-photo", {
          photoId: photo.id,
          bytes: bytes.byteLength,
          contentType: object.contentType,
        });
        photoBytes.push({
          bytes,
          contentType: object.contentType,
        });
      }

      // One unit per photo: each photo is at least one model call.
      if (photoBytes.length > 0) {
        await consumeAiUnits(context.db, context.userId, photoBytes.length);
      }

      console.info("[pantri:extract]", "action:calling-extract", { photos: photoBytes.length });
      const extracted = await extractRecipeFromPhotos({
        photos: photoBytes,
        ai: env.AI,
      });
      console.info("[pantri:extract]", "action:extracted", {
        name: extracted.name,
        servings: extracted.servings,
        ingredientCount: extracted.ingredients.length,
        stepCount: extracted.steps.length,
      });
      const recipe = await pantri.recipes.create({
        name: extracted.name,
        description: extracted.description ?? undefined,
        book: extracted.book ?? undefined,
        page: extracted.page ?? undefined,
        servings: extracted.servings && extracted.servings > 0 ? extracted.servings : undefined,
        ingredients: extracted.ingredients,
        steps: extracted.steps,
      });
      console.info("[pantri:extract]", "action:created-recipe", { recipeId: recipe.id });
      await pantri.photos.attachToRecipe(
        pending.map((photo) => photo.id),
        recipe.id,
      );
      console.info("[pantri:extract]", "action:attached-photos", {
        recipeId: recipe.id,
        photoCount: pending.length,
      });
      await notifyPantryMutation(context, env);
      console.info("[pantri:extract]", "action:redirecting", { recipeId: recipe.id });
      throw redirect(pantryPath(context.pantryId, `recipes/${recipe.id}`));
    } catch (error) {
      if (error instanceof Response) throw error;
      return { error: error instanceof Error ? error.message : "Could not create recipe draft." };
    }
  }

  if (intent === "extract-url") {
    // The manual form's "Import from this link" sends its Link field instead.
    const url = getString(formData, "url") || getString(formData, "link");
    if (!url) {
      return { error: "Paste a recipe link first." };
    }

    try {
      const env = getWorkerEnv();
      const { recipe: extracted, sourceUrl } = await extractRecipeFromUrl({
        url,
        ai: env.AI,
        beforeAi: async () => {
          await consumeAiUnits(context.db, context.userId, 1);
        },
        // The form field is ignored wherever the switch isn't offered.
        alwaysUseAi: aiSwitchEnabled() && formData.get("alwaysUseAi") === "on",
        youtubeApiKey: getPantriEnv().YOUTUBE_API_KEY,
      });
      const recipe = await pantri.recipes.create({
        name: extracted.name,
        description: extracted.description ?? undefined,
        link: sourceUrl,
        servings: extracted.servings && extracted.servings > 0 ? extracted.servings : undefined,
        ingredients: extracted.ingredients,
        steps: extracted.steps,
      });
      await notifyPantryMutation(context, env);
      throw redirect(pantryPath(context.pantryId, `recipes/${recipe.id}`));
    } catch (error) {
      if (error instanceof Response) throw error;
      const message =
        error instanceof RecipeUrlError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Could not import that recipe.";
      return { error: message, url };
    }
  }

  return { error: "Unknown action." };
}
