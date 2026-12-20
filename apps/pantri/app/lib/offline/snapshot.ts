import type { IngredientCategoryOverrides } from "~/lib/ingredient-sections";
import { SNAPSHOT_STORE, withStore } from "~/lib/offline/db";
import { emitShoppingOfflineChange, type ShoppingOfflineChangeDetail } from "~/lib/offline/events";
import type { ShoppingSnapshot } from "~/lib/offline/types";
import {
  type RegularsPull,
  serializeShoppingRecipes,
  withRegularsDefaults,
} from "~/lib/offline/types";
import type { OddBit } from "~/lib/recipe-schema";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

export async function readShoppingSnapshot(pantryId: string): Promise<ShoppingSnapshot | null> {
  try {
    const stored = await withStore<ShoppingSnapshot | undefined>(
      SNAPSHOT_STORE,
      "readonly",
      (store) => store.get(pantryId),
    );
    return stored ? withRegularsDefaults(stored) : null;
  } catch {
    return null;
  }
}

export async function writeShoppingSnapshot(
  pantryId: string,
  input: {
    shoppingRecipes: ShoppingRecipeRecord[];
    oddBits: OddBit[];
    categoryOverrides?: IngredientCategoryOverrides;
    regulars?: RegularsPull;
  },
  options?: { priority?: ShoppingOfflineChangeDetail["priority"]; emit?: boolean },
): Promise<void> {
  const previous = await readShoppingSnapshot(pantryId);
  const snapshot: ShoppingSnapshot = {
    pantryId,
    updatedAt: Date.now(),
    shoppingRecipes: serializeShoppingRecipes(input.shoppingRecipes),
    oddBits: input.oddBits,
    categoryOverrides: input.categoryOverrides ?? previous?.categoryOverrides ?? {},
    regulars: input.regulars?.items ?? previous?.regulars ?? [],
    regularsFreshStartAt: input.regulars
      ? input.regulars.freshStartAt
      : (previous?.regularsFreshStartAt ?? null),
  };
  await withStore(SNAPSHOT_STORE, "readwrite", (store) => store.put(snapshot));
  if (options?.emit === false) return;
  emitShoppingOfflineChange({ priority: options?.priority ?? "urgent" });
}

export async function putShoppingSnapshot(
  snapshot: ShoppingSnapshot,
  options?: { emit?: boolean; priority?: ShoppingOfflineChangeDetail["priority"] },
): Promise<void> {
  await withStore(SNAPSHOT_STORE, "readwrite", (store) =>
    store.put({ ...snapshot, updatedAt: Date.now() }),
  );
  if (options?.emit === false) return;
  emitShoppingOfflineChange({ priority: options?.priority ?? "urgent" });
}
