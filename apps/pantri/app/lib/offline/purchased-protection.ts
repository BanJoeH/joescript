import { getCanonicalIngredientName } from "~/lib/ingredient-name";
import type { OutboxEntry } from "~/lib/offline/types";

/** Keep just-folded purchased flags briefly so a stale SSE/focus pull can't clobber them. */
const FOLD_PROTECTION_TTL_MS = 30_000;

type Protection = {
  oddBitIds: Set<string>;
  ingredientNames: Set<string>;
  ingredientKeys: Set<string>;
  /** Client ids of menu recipes / odd bits this device added and the server may not show yet. */
  addedShoppingRecipeIds: Set<string>;
  addedOddBitIds: Set<string>;
  /** Canonical names this device moved to another aisle, that the server may not show yet. */
  categoryNames: Set<string>;
  /** clear-odd-bits-purchased / clear-all — protect every purchased flag. */
  all: boolean;
  /** Regulars this device changed, added or removed, that the server may not show yet. */
  regularIds: Set<string>;
  addedRegularIds: Set<string>;
  removedRegularIds: Set<string>;
  /** Start fresh or its Undo: every regular, and when Start fresh was last pressed. */
  allRegulars: boolean;
};

const recentFolds: { entry: OutboxEntry; until: number }[] = [];

export function resetPurchasedProtectionForTests() {
  recentFolds.length = 0;
}

/** Record a successfully drained entry so pull-merge still prefers its purchased flags briefly. */
export function rememberFoldedPurchasedProtection(entry: OutboxEntry) {
  const now = Date.now();
  for (let i = recentFolds.length - 1; i >= 0; i--) {
    if ((recentFolds[i]?.until ?? 0) <= now) recentFolds.splice(i, 1);
  }
  recentFolds.push({ entry, until: now + FOLD_PROTECTION_TTL_MS });
}

function addEntryToProtection(protection: Protection, entry: OutboxEntry) {
  const intent = entry.fields.intent ?? "";

  if (intent === "add-from-recipe") {
    const id = (entry.fields.id ?? "").trim();
    if (id) protection.addedShoppingRecipeIds.add(id);
    return;
  }

  if (intent === "add-odd-bit") {
    const id = (entry.fields.id ?? entry.fields.clientPendingId ?? "").trim();
    if (id) protection.addedOddBitIds.add(id);
    return;
  }

  if (intent === "add-regular") {
    const id = (entry.fields.id ?? "").trim();
    if (id) protection.addedRegularIds.add(id);
    return;
  }

  if (intent === "remove-regular") {
    const id = (entry.fields.id ?? "").trim();
    if (id) protection.removedRegularIds.add(id);
    return;
  }

  if (intent === "set-regular-status" || intent === "set-regular-frequency") {
    const id = (entry.fields.id ?? "").trim();
    if (id) protection.regularIds.add(id);
    return;
  }

  if (intent === "regulars-fresh-start" || intent === "restore-regulars") {
    protection.allRegulars = true;
    return;
  }

  if (intent === "set-category") {
    const name = (entry.fields.name ?? "").trim();
    if (name) protection.categoryNames.add(getCanonicalIngredientName(name));
    return;
  }

  if (intent === "toggle-odd-bit") {
    const id = (entry.fields.id ?? "").trim();
    if (id) protection.oddBitIds.add(id);
    return;
  }

  if (intent === "clear-odd-bits-purchased" || intent === "clear-all-purchased") {
    protection.all = true;
    return;
  }

  if (intent === "toggle") {
    const name = (entry.fields.name ?? "").trim();
    if (name) protection.ingredientNames.add(getCanonicalIngredientName(name));
    return;
  }

  if (intent === "toggle-ingredient") {
    const recipeId = (entry.fields.shoppingRecipeId ?? "").trim();
    const ingredientId = (entry.fields.ingredientId ?? "").trim();
    if (recipeId && ingredientId) {
      protection.ingredientKeys.add(`${recipeId}:${ingredientId}`);
    }
    return;
  }

  if (intent === "clear-recipe-purchased") {
    const recipeId = (entry.fields.shoppingRecipeId ?? "").trim();
    if (recipeId) protection.ingredientKeys.add(`${recipeId}:*`);
  }
}

export function purchasedProtectionFromOutbox(entries: OutboxEntry[]): Protection {
  const protection: Protection = {
    oddBitIds: new Set(),
    ingredientNames: new Set(),
    ingredientKeys: new Set(),
    addedShoppingRecipeIds: new Set(),
    addedOddBitIds: new Set(),
    categoryNames: new Set(),
    all: false,
    regularIds: new Set(),
    addedRegularIds: new Set(),
    removedRegularIds: new Set(),
    allRegulars: false,
  };

  for (const entry of entries) {
    if (entry.status !== "pending") continue;
    addEntryToProtection(protection, entry);
  }

  const now = Date.now();
  for (const fold of recentFolds) {
    if (fold.until <= now) continue;
    addEntryToProtection(protection, { ...fold.entry, status: "pending" });
  }

  return protection;
}

export function isOddBitPurchasedProtected(protection: Protection, oddBitId: string) {
  return protection.all || protection.oddBitIds.has(oddBitId);
}

export function isIngredientPurchasedProtected(
  protection: Protection,
  input: { recipeId: string; ingredientId: string; name: string },
) {
  if (protection.all) return true;
  if (protection.ingredientKeys.has(`${input.recipeId}:${input.ingredientId}`)) return true;
  if (protection.ingredientKeys.has(`${input.recipeId}:*`)) return true;
  return protection.ingredientNames.has(getCanonicalIngredientName(input.name));
}

/** A local-only row this device added (queued, or synced moments ago) that a pull may not show yet. */
export function isShoppingRecipeAddProtected(protection: Protection, shoppingRecipeId: string) {
  return protection.addedShoppingRecipeIds.has(shoppingRecipeId);
}

export function isOddBitAddProtected(protection: Protection, oddBitId: string) {
  return protection.addedOddBitIds.has(oddBitId);
}

/** A regular whose state this device changed and the server may not show yet. */
export function isRegularProtected(protection: Protection, input: { id: string; name: string }) {
  return (
    protection.all ||
    protection.allRegulars ||
    protection.regularIds.has(input.id) ||
    protection.ingredientNames.has(getCanonicalIngredientName(input.name))
  );
}

export function isRegularAddProtected(protection: Protection, id: string) {
  return protection.addedRegularIds.has(id);
}

export function isRegularRemoveProtected(protection: Protection, id: string) {
  return protection.removedRegularIds.has(id);
}

export function isRegularsFreshStartProtected(protection: Protection) {
  return protection.allRegulars;
}

export function isCategoryProtected(protection: Protection, canonicalName: string) {
  return protection.categoryNames.has(canonicalName);
}
