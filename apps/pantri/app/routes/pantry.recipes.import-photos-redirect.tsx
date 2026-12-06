import { redirect } from "react-router";

import { pantryPath } from "~/lib/pantry-path";

import type { Route } from "./+types/pantry.recipes.import-photos-redirect";

/** Old import URL → the Add recipe page, which now holds links, photos and typing. */
export async function loader({ params }: Route.LoaderArgs) {
  throw redirect(pantryPath(params.pantryId, "recipes/add"));
}
