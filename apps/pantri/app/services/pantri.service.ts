import { createCategoriesService } from "~/services/categories.service";
import { createOddBitsService } from "~/services/odd-bits.service";
import { createPantriesService } from "~/services/pantries.service";
import { createPhotosService } from "~/services/photos.service";
import { createRecipesService } from "~/services/recipes.service";
import { createRegularsService } from "~/services/regulars.service";
import { createShoppingService } from "~/services/shopping.service";
import type { PantriContext } from "~/services/types";

export function createPantriService(context: PantriContext) {
  return {
    recipes: createRecipesService(context),
    shopping: createShoppingService(context),
    oddBits: createOddBitsService(context),
    regulars: createRegularsService(context),
    categories: createCategoriesService(context),
    photos: createPhotosService(context),
    pantries: createPantriesService({
      db: context.db,
      userId: context.userId,
      recipeShares: context.recipeShares,
      photosBucket: context.photosBucket,
    }),
  };
}

export type PantriService = ReturnType<typeof createPantriService>;
