import {
  isCategoryProtected,
  isIngredientPurchasedProtected,
  isOddBitAddProtected,
  isOddBitPurchasedProtected,
  isRegularAddProtected,
  isRegularProtected,
  isRegularRemoveProtected,
  isRegularsFreshStartProtected,
  isShoppingRecipeAddProtected,
  purchasedProtectionFromOutbox,
} from "~/lib/offline/purchased-protection";
import type { OutboxEntry, SerializedShoppingRecipe, ShoppingSnapshot } from "~/lib/offline/types";
import { pantryPath } from "~/lib/pantry-path";
import type { OddBit } from "~/lib/recipe-schema";
import type { Regular } from "~/lib/regulars";

export type PurchasedRepair = {
  actionPath: string;
  fields: Record<string, string>;
};

/**
 * After a server pull, reconcile with the local snapshot.
 *
 * Purchased flags only prefer local (and enqueue a repair) when that entity is
 * covered by a pending outbox intent or a just-folded drain — otherwise accept
 * the server so another device/member's writes aren't clobbered.
 */
export function mergeServerSnapshotWithLocal(
  pantryId: string,
  server: ShoppingSnapshot,
  local: ShoppingSnapshot | null,
  options?: { pendingOutbox?: OutboxEntry[] },
): { merged: ShoppingSnapshot; repairs: PurchasedRepair[] } {
  if (!local) return { merged: server, repairs: [] };

  const protection = purchasedProtectionFromOutbox(options?.pendingOutbox ?? []);
  const repairs: PurchasedRepair[] = [];
  const shoppingAction = pantryPath(pantryId, "shopping");
  const sortedAction = pantryPath(pantryId, "shopping/sorted");

  const localOddById = new Map(local.oddBits.map((bit) => [bit.id, bit]));
  const oddBits: OddBit[] = server.oddBits.map((serverBit) => {
    const localBit = localOddById.get(serverBit.id);
    if (!localBit || localBit.purchased === serverBit.purchased) return serverBit;
    if (!isOddBitPurchasedProtected(protection, localBit.id)) return serverBit;
    repairs.push({
      actionPath: shoppingAction,
      fields: {
        intent: "toggle-odd-bit",
        id: localBit.id,
        purchased: String(localBit.purchased),
      },
    });
    return { ...serverBit, purchased: localBit.purchased };
  });

  // Keep a local-only odd bit only while it's this device's own add that the server may not
  // show yet (queued, or just drained). Anything else missing from the server was removed —
  // maybe by another device — and keeping it would bring it back for good.
  for (const localBit of local.oddBits) {
    if (oddBits.some((bit) => bit.id === localBit.id)) continue;
    if (!isOddBitAddProtected(protection, localBit.id)) continue;
    oddBits.push(localBit);
  }

  const localRecipeById = new Map(local.shoppingRecipes.map((recipe) => [recipe.id, recipe]));
  const shoppingRecipes: SerializedShoppingRecipe[] = server.shoppingRecipes.map((serverRecipe) => {
    const localRecipe = localRecipeById.get(serverRecipe.id);
    if (!localRecipe) return serverRecipe;

    const localIngById = new Map(localRecipe.ingredients.map((ing) => [ing.id, ing]));
    const ingredients = serverRecipe.ingredients.map((serverIng) => {
      const localIng = localIngById.get(serverIng.id);
      if (!localIng || localIng.purchased === serverIng.purchased) return serverIng;
      if (
        !isIngredientPurchasedProtected(protection, {
          recipeId: serverRecipe.id,
          ingredientId: localIng.id,
          name: localIng.name,
        })
      ) {
        return serverIng;
      }

      // Prefer name toggle on sorted path so all instances stay consistent on replay.
      repairs.push({
        actionPath: sortedAction,
        fields: {
          intent: "toggle",
          name: localIng.name,
          purchased: String(localIng.purchased),
        },
      });
      return { ...serverIng, purchased: localIng.purchased };
    });

    return { ...serverRecipe, ingredients };
  });

  // Same for menu recipes: keep only this device's own undrained / just-folded adds.
  for (const localRecipe of local.shoppingRecipes) {
    if (shoppingRecipes.some((recipe) => recipe.id === localRecipe.id)) continue;
    if (!isShoppingRecipeAddProtected(protection, localRecipe.id)) continue;
    shoppingRecipes.push(localRecipe);
  }

  return {
    merged: {
      ...server,
      oddBits,
      shoppingRecipes,
      categoryOverrides: mergeCategoryOverrides(server, local, protection),
      ...mergeRegulars(server, local, protection),
    },
    repairs: dedupeRepairs(repairs),
  };
}

/**
 * The server's aisles win, so a move made on another device shows here. A local aisle is
 * kept only for an item this device moved itself that the server may not show yet.
 * (A pull that sends no aisles, like the home page's, already carries the local ones in
 * `server` — see writeSnapshotBaseAndApply.)
 */
function mergeCategoryOverrides(
  server: ShoppingSnapshot,
  local: ShoppingSnapshot,
  protection: ReturnType<typeof purchasedProtectionFromOutbox>,
): ShoppingSnapshot["categoryOverrides"] {
  const merged = { ...server.categoryOverrides };
  for (const [name, section] of Object.entries(local.categoryOverrides)) {
    if (isCategoryProtected(protection, name)) merged[name] = section;
  }
  return merged;
}

/**
 * The server's Regulars win, so another phone's check shows here. This device's own
 * changes the server may not show yet (queued, or synced moments ago) are kept. No repairs:
 * a queued change is applied over this base anyway.
 */
function mergeRegulars(
  server: ShoppingSnapshot,
  local: ShoppingSnapshot,
  protection: ReturnType<typeof purchasedProtectionFromOutbox>,
): Pick<ShoppingSnapshot, "regulars" | "regularsFreshStartAt"> {
  const localById = new Map((local.regulars ?? []).map((item) => [item.id, item]));
  const regulars: Regular[] = [];
  for (const serverItem of server.regulars ?? []) {
    const localItem = localById.get(serverItem.id);
    if (!localItem) {
      if (!isRegularRemoveProtected(protection, serverItem.id)) regulars.push(serverItem);
      continue;
    }
    regulars.push(isRegularProtected(protection, localItem) ? localItem : serverItem);
  }
  for (const localItem of local.regulars ?? []) {
    if (regulars.some((item) => item.id === localItem.id)) continue;
    if (isRegularAddProtected(protection, localItem.id)) regulars.push(localItem);
  }
  return {
    regulars,
    regularsFreshStartAt: isRegularsFreshStartProtected(protection)
      ? (local.regularsFreshStartAt ?? null)
      : (server.regularsFreshStartAt ?? null),
  };
}

function dedupeRepairs(repairs: PurchasedRepair[]): PurchasedRepair[] {
  const seen = new Set<string>();
  const out: PurchasedRepair[] = [];
  for (const repair of repairs) {
    const key = `${repair.actionPath}|${repair.fields.intent}|${repair.fields.id ?? ""}|${repair.fields.name ?? ""}|${repair.fields.purchased ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(repair);
  }
  return out;
}
