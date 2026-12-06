import { BackHeader } from "~/components/back-header";
import { emptyRecipeFormDefaultValues, RecipeForm } from "~/components/recipes/recipe-form";
import { pantryPath } from "~/lib/pantry-path";
import { recipeDraftKey } from "~/lib/recipe-draft";

import type { Route } from "./+types/pantry.recipes.new";

export { action } from "./pantry.recipes.new.server";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "New recipe · Pantri" }];
}

export default function NewRecipePage({ params, actionData }: Route.ComponentProps) {
  return (
    <div className="flex flex-col gap-6">
      <BackHeader
        back={{ to: pantryPath(params.pantryId, "recipes/add"), label: "Add recipe" }}
        title="New recipe"
      />

      <RecipeForm
        defaultValues={emptyRecipeFormDefaultValues}
        draftKey={recipeDraftKey(params.pantryId)}
        error={actionData?.error}
        importLinkAction={pantryPath(params.pantryId, "recipes/add")}
        submitLabel="Create recipe"
      />
    </div>
  );
}
