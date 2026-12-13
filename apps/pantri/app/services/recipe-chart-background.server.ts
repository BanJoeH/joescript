import { waitUntil } from "cloudflare:workers";

import { getWorkerEnv } from "~/lib/context.server";
import type { Database } from "~/lib/db.server";
import { consumeAiUnits } from "~/services/ai-quota.server";
import { type ChartRecipe, redrawRecipeChartIfCharted } from "~/services/recipe-chart.server";

/**
 * pantri-dev only (PANTRI_RECIPE_CHARTS in wrangler.jsonc): recipe charts. Off in
 * production until charts are released.
 */
export function recipeChartsEnabled(): boolean {
  return getWorkerEnv().PANTRI_RECIPE_CHARTS === "1";
}

/**
 * After an edit, redraws the recipe's chart if it has one, once the response has
 * gone: saving doesn't wait for the model.
 */
export function redrawChartAfterEdit(options: {
  db: Database;
  userId: string;
  recipe: ChartRecipe & { id: string };
}): void {
  if (!recipeChartsEnabled()) return;
  const { db, userId, recipe } = options;
  waitUntil(
    redrawRecipeChartIfCharted({
      db,
      ai: getWorkerEnv().AI,
      recipeId: recipe.id,
      recipe,
      beforeAi: async () => {
        await consumeAiUnits(db, userId, 1);
      },
    }),
  );
}
