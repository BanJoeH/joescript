import { useSyncExternalStore } from "react";

/** How the recipes list shows on this device: compact text rows or photo tiles. */
export type RecipesView = "list" | "tiles";

export const RECIPES_VIEW_KEY = "pantri.recipesView";

const listeners = new Set<() => void>();

export function readRecipesView(): RecipesView {
  try {
    return localStorage.getItem(RECIPES_VIEW_KEY) === "tiles" ? "tiles" : "list";
  } catch {
    return "list";
  }
}

export function writeRecipesView(view: RecipesView) {
  try {
    localStorage.setItem(RECIPES_VIEW_KEY, view);
  } catch {
    // Ignore quota / private mode failures.
  }
  for (const listener of listeners) listener();
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  function onStorage(event: StorageEvent) {
    if (event.key === RECIPES_VIEW_KEY || event.key === null) onStoreChange();
  }
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** The chosen view, remembered per device. The server always renders the list. */
export function useRecipesView() {
  const view = useSyncExternalStore(subscribe, readRecipesView, (): RecipesView => "list");
  return { view, setView: writeRecipesView };
}
