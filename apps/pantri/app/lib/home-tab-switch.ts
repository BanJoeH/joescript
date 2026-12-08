import { useSyncExternalStore } from "react";
import { useLocation } from "react-router";

import type { HomeTab } from "~/lib/home-tab-scroll";
import { pantryPath } from "~/lib/pantry-path";

/**
 * Switching between the Menu and Recipes tabs shows at once, and the URL follows.
 *
 * A tap on the dock or a swipe records the tab here first, so the dock's pill, the
 * swiper and Start shopping move on the next frame. The URL change comes after: React
 * Router can hold a navigation back (a data refresh in flight, the page redrawing), and
 * the tab shouldn't wait for it. Once the URL arrives the record is cleared.
 */
type PendingTab = { pantryId: string; tab: HomeTab };

let pending: PendingTab | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Show `tab` now, ahead of the URL. */
export function switchHomeTab(pantryId: string, tab: HomeTab) {
  if (pending?.pantryId === pantryId && pending.tab === tab) return;
  pending = { pantryId, tab };
  emit();
}

/** The URL has caught up (or gone elsewhere): it says which tab shows again. */
export function clearHomeTabSwitch() {
  if (!pending) return;
  pending = null;
  emit();
}

/** The home tab a pathname shows, or null when it isn't one of them. */
export function homeTabFromPath(pathname: string, pantryId: string): HomeTab | null {
  const path = pathname.replace(/\/$/, "");
  if (path === pantryPath(pantryId, "shopping")) return "shopping";
  if (path === pantryPath(pantryId, "recipes")) return "recipes";
  return null;
}

/** The tab showing: a switch not yet in the URL wins, but only while on a home tab. */
export function resolveHomeTab(
  pathname: string,
  pantryId: string,
  switching: PendingTab | null,
): HomeTab | null {
  const fromPath = homeTabFromPath(pathname, pantryId);
  if (fromPath && switching?.pantryId === pantryId) return switching.tab;
  return fromPath;
}

/** The home tab showing for this pantry, or null when the page isn't Menu or Recipes. */
export function useHomeTab(pantryId: string | null | undefined): HomeTab | null {
  const location = useLocation();
  const switching = useSyncExternalStore(
    subscribe,
    () => pending,
    () => null,
  );
  return pantryId ? resolveHomeTab(location.pathname, pantryId, switching) : null;
}
