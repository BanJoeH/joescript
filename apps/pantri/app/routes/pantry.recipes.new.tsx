import { BackHeader } from "~/components/back-header";
import { emptyRecipeFormDefaultValues, RecipeForm } from "~/components/recipes/recipe-form";
import { pantryPath } from "~/lib/pantry-path";
import { recipeDraftKey } from "~/lib/recipe-draft";

import type { Route } from "./+types/pantry.recipes.new";

export { action, loader } from "./pantry.recipes.new.server";

/** Book suggestions are a nicety: offline, the form still opens without them. */
export async function clientLoader({ serverLoader }: Route.ClientLoaderArgs) {
  try {
    return await serverLoader();
  } catch {
    return { books: [] as string[] | Promise<string[]> };
  }
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "New recipe · Pantri" }];
}

export default function NewRecipePage({ params, loaderData, actionData }: Route.ComponentProps) {
  return (
    <div className="flex flex-col gap-6">
      <BackHeader
        back={{ to: pantryPath(params.pantryId, "recipes/add"), label: "Add recipe" }}
        title="New recipe"
      />

      <RecipeForm
        books={loaderData.books}
        defaultValues={emptyRecipeFormDefaultValues}
        draftKey={recipeDraftKey(params.pantryId)}
        error={actionData?.error}
        importLinkAction={pantryPath(params.pantryId, "recipes/add")}
        submitLabel="Create recipe"
      />
    </div>
  );
}
