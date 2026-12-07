import { useMemo, useSyncExternalStore } from "react";

/**
 * Recipes left out of the one-off name tidy, remembered per pantry on this device:
 * "skipped" ones the tidy page no longer offers, and "dismissed" ones the recipes
 * list no longer nags about (the tidy page still offers those).
 */
type TidyList = "skipped" | "dismissed";

const listeners = new Set<() => void>();

export function recipeTidyKey(pantryId: string, list: TidyList) {
  return `pantri.recipeTidy.${list}.${pantryId}`;
}

function readRaw(key: string): string {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

export function parseIds(raw: string): Set<string> {
  try {
    const value: unknown = JSON.parse(raw);
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function write(key: string, ids: Set<string>) {
  try {
    if (ids.size === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    // Ignore quota / private mode failures.
  }
  for (const listener of listeners) listener();
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key.startsWith("pantri.recipeTidy.")) onStoreChange();
  }
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useRecipeTidyIds(pantryId: string, list: TidyList) {
  const key = recipeTidyKey(pantryId, list);
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => "[]",
  );
  const ids = useMemo(() => parseIds(raw), [raw]);
  return {
    ids,
    add: (newIds: string[]) => write(key, new Set([...parseIds(readRaw(key)), ...newIds])),
    clear: () => write(key, new Set()),
  };
}
