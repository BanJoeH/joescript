import { redirect } from "react-router";

import { getPantriEnv, getWorkerEnv } from "~/lib/context.server";
import { getString } from "~/lib/forms.server";
import { pantryPath } from "~/lib/pantry-path";
import { requirePantriService } from "~/services";
import { notifyPantryMutation } from "~/services/realtime.server";

import type { Route } from "./+types/pantry.recipes.$recipeId";

export async function loader({ request, params }: Route.LoaderArgs) {
  const { pantri, pantryId } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const recipe = await pantri.recipes.get(params.recipeId);

  if (!recipe) {
    throw new Response("Recipe not found", { status: 404 });
  }

  // The shopping list feeds the "on list" count on the Add to list button.
  const [photos, cover, shoppingRecipes, oddBits] = await Promise.all([
    pantri.photos.listForRecipe(recipe.id),
    pantri.photos.getCover(recipe.id),
    pantri.shopping.list(),
    pantri.oddBits.list(),
  ]);

  return {
    recipe,
    pantryId,
    photos: photos.map((photo) => ({ id: photo.id })),
    cover: cover ? { id: cover.id } : null,
    shoppingRecipes,
    oddBits,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { pantri, context } = await requirePantriService(request, getPantriEnv(), params.pantryId);
  const formData = await request.formData();
  const intent = getString(formData, "intent");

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
