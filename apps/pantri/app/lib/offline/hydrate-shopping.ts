import type { IngredientCategoryOverrides } from "~/lib/ingredient-sections";
import { groupBySection } from "~/lib/ingredient-sections";
import { applyOutboxToSnapshot } from "~/lib/offline/apply-outbox";
import { mergeServerSnapshotWithLocal } from "~/lib/offline/merge-server-snapshot";
import { enqueueOutbox, listOutbox } from "~/lib/offline/outbox";
import {
  putShoppingSnapshot,
  readShoppingSnapshot,
  writeShoppingSnapshot,
} from "~/lib/offline/snapshot";
import {
  deserializeShoppingRecipes,
  type RegularsPull,
  type ShoppingSnapshot,
  serializeShoppingRecipes,
} from "~/lib/offline/types";
import type { OddBit } from "~/lib/recipe-schema";
import { aggregateIngredients } from "~/lib/shopping-aggregation";
import type { SortedSectionState } from "~/lib/shopping-local-merge";
import { shoppingLines } from "~/lib/shopping-week";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

export async function loadOfflineShoppingSnapshot(pantryId: string): Promise<{
  snapshot: ShoppingSnapshot;
  applied: ShoppingSnapshot;
} | null> {
  const snapshot = await readShoppingSnapshot(pantryId);
  if (!snapshot) return null;
  const outbox = await listOutbox(pantryId);
  return { snapshot, applied: applyOutboxToSnapshot(snapshot, outbox) };
}

/** Write server loader payload as snapshot base, return base+outbox for first paint. */
export async function writeSnapshotBaseAndApply(
  pantryId: string,
  input: {
    shoppingRecipes: ShoppingRecipeRecord[];
    oddBits: OddBit[];
    categoryOverrides?: IngredientCategoryOverrides;
    /** Left out by a pull that doesn't load Regulars: the device's copy is kept. */
    regulars?: RegularsPull;
  },
): Promise<ShoppingSnapshot> {
  const previous = await readShoppingSnapshot(pantryId);
  const pendingOutbox = (await listOutbox(pantryId)).filter((entry) => entry.status === "pending");
  const serverBase: ShoppingSnapshot = {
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

  const { merged, repairs } = mergeServerSnapshotWithLocal(pantryId, serverBase, previous, {
    pendingOutbox,
  });

  // Server pull — notify UI as a transition so toggles stay urgent.
  await putShoppingSnapshot(merged, { priority: "transition" });

  // Re-push only protected disagreements (pending outbox / just-folded drains).
  for (const repair of repairs) {
    await enqueueOutbox({
      pantryId,
      actionPath: repair.actionPath,
      fields: repair.fields,
    });
  }

  const snapshot = await readShoppingSnapshot(pantryId);
  if (!snapshot) {
    throw new Error("Failed to persist shopping snapshot");
  }
  const outbox = await listOutbox(pantryId);
  return applyOutboxToSnapshot(snapshot, outbox);
}

export function sectionsFromSnapshot(snapshot: ShoppingSnapshot): SortedSectionState[] {
  const shoppingRecipes = deserializeShoppingRecipes(snapshot.shoppingRecipes);
  const lines = shoppingLines(shoppingRecipes, snapshot.oddBits, snapshot.regulars);
  const aggregated = aggregateIngredients(lines);
  return groupBySection(aggregated, (item) => item.name, snapshot.categoryOverrides);
}

// Re-export for callers that only need a raw write without merge (tests/seed).
export { writeShoppingSnapshot };
