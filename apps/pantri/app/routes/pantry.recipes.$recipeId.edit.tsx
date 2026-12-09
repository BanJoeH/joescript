import { useEffect, useState } from "react";
import { BackHeader } from "~/components/back-header";
import { ConfirmSheet } from "~/components/confirm-sheet";
import { DeleteForm } from "~/components/delete-form";
import { RecipeForm } from "~/components/recipes/recipe-form";
import { forgetHomeRecipe } from "~/lib/home-recipes-cache";
import { pantryPath } from "~/lib/pantry-path";
import { recipeDraftKey } from "~/lib/recipe-draft";

import type { Route } from "./+types/pantry.recipes.$recipeId.edit";

export { action, loader } from "./pantry.recipes.$recipeId.edit.server";

/** Saving changes the recipe: the home page's copy is out of date until it reloads. */
export async function clientAction({ serverAction, params }: Route.ClientActionArgs) {
  forgetHomeRecipe(params.pantryId, params.recipeId);
  return serverAction();
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Edit recipe · Pantri" }];
}

function shoppingCopyDescription(count: number) {
  return count === 1
    ? "Also update 1 shopping list copy of this recipe?"
    : `Also update ${count} shopping list copies of this recipe?`;
}

export default function EditRecipePage({ loaderData, actionData }: Route.ComponentProps) {
  const { recipe, pantryId, books } = loaderData;
  const shoppingCopyCount =
    actionData && "shoppingCopyCount" in actionData ? (actionData.shoppingCopyCount ?? 0) : 0;
  const [syncSheetOpen, setSyncSheetOpen] = useState(false);

  useEffect(() => {
    if (
      actionData &&
      "saved" in actionData &&
      actionData.saved &&
      "shoppingCopyCount" in actionData &&
      (actionData.shoppingCopyCount ?? 0) > 0
    ) {
      setSyncSheetOpen(true);
    }
  }, [actionData]);

  return (
    <div className="flex flex-col gap-6">
      <BackHeader
        actions={<DeleteForm confirmMessage={`Delete "${recipe.name}"?`} />}
        back={{ to: pantryPath(pantryId, `recipes/${recipe.id}`), label: recipe.name }}
        title="Edit recipe"
      />

      <RecipeForm
        books={books}
        defaultValues={{
          name: recipe.name,
          description: recipe.description ?? "",
          link: recipe.link ?? "",
          book: recipe.book ?? "",
          page: recipe.page ?? "",
          servings: recipe.servings ? String(recipe.servings) : "",
          ingredients: recipe.ingredients,
          steps: recipe.steps,
        }}
        draftKey={recipeDraftKey(pantryId, recipe.id)}
        error={actionData?.error}
        submitLabel="Save recipe"
      />

      <ConfirmSheet
        cancelLabel="Not now"
        confirmLabel="Update shopping list"
        description={shoppingCopyDescription(shoppingCopyCount ?? 0)}
        intent="sync-to-shopping"
        onOpenChange={setSyncSheetOpen}
        open={syncSheetOpen}
        title="Update shopping list?"
      />
    </div>
  );
}
