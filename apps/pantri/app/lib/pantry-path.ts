const RESERVED_PATH_SEGMENTS = new Set(["pantries", "login", "logout", "api"]);

export function pantryPath(pantryId: string, path = "") {
  const normalized = path.replace(/^\//, "");
  return normalized ? `/${pantryId}/${normalized}` : `/${pantryId}`;
}

/** Home swiper tab index for `/:pantryId/shopping` vs `/:pantryId/recipes`. */
export function getHomeTabIndex(pathname: string, pantryId: string): 0 | 1 {
  return pathname === pantryPath(pantryId, "recipes") ? 1 : 0;
}

export function getPantryIdFromPath(pathname: string) {
  const segment = pathname.split("/").filter(Boolean)[0];
  if (!segment || RESERVED_PATH_SEGMENTS.has(segment)) {
    return null;
  }
  return segment;
}

const WIDE_RECIPE_EXCLUDED = new Set(["new", "add", "import-photos"]);

/**
 * Pages that use the wider desktop layout: the planning page (Menu and Recipes side
 * by side) and a recipe. Forms, settings and In the shop keep the phone column.
 */
export function usesWideLayout(pathname: string, pantryId: string): boolean {
  const path = pathname.replace(/\/$/, "");
  if (path === pantryPath(pantryId, "shopping") || path === pantryPath(pantryId, "recipes")) {
    return true;
  }
  const prefix = `${pantryPath(pantryId, "recipes")}/`;
  if (!path.startsWith(prefix)) return false;
  const rest = path.slice(prefix.length).split("/");
  return rest.length === 1 && !WIDE_RECIPE_EXCLUDED.has(rest[0]);
}

const DOCKED_RECIPE_PAGES = new Set(["add", "import-photos", "tidy"]);

/**
 * Pages for one job (a recipe being cooked, the recipe form) hide the phone dock, so
 * their own floating bar is the only thing at the bottom; you leave them by going back.
 */
export function hidesPhoneDock(pathname: string, pantryId: string): boolean {
  const path = pathname.replace(/\/$/, "");
  const prefix = `${pantryPath(pantryId, "recipes")}/`;
  if (!path.startsWith(prefix)) return false;
  const rest = path.slice(prefix.length).split("/");
  if (rest.length === 2) return rest[1] === "edit";
  return rest.length === 1 && !DOCKED_RECIPE_PAGES.has(rest[0]);
}
