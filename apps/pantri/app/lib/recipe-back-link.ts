import { pantryPath } from "~/lib/pantry-path";

/** Navigation state a link puts on the recipe page so its back link returns there. */
export const RECIPE_BACK_TO_MENU = { recipeBack: "menu" } as const;

/** Where the recipe page's back link goes: the Menu when opened from it, else Recipes. */
export function recipeBackLink(state: unknown, pantryId: string) {
  const fromMenu =
    typeof state === "object" &&
    state !== null &&
    (state as { recipeBack?: unknown }).recipeBack === "menu";
  return fromMenu
    ? { to: pantryPath(pantryId, "shopping"), label: "Menu" }
    : { to: pantryPath(pantryId, "recipes"), label: "Recipes" };
}
