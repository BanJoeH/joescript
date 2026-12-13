import { waitUntil } from "cloudflare:workers";

import { getWorkerEnv } from "~/lib/context.server";
import type { Database } from "~/lib/db.server";
import { consumeAiUnits } from "~/services/ai-quota.server";
import { type ChartRecipe, drawRecipeChartAfterSave } from "~/services/recipe-chart.server";

/**
 * pantri-dev only (PANTRI_RECIPE_CHARTS in wrangler.jsonc): recipe charts. Off in
 * production until charts are released.
 */
export function recipeChartsEnabled(): boolean {
  return getWorkerEnv().PANTRI_RECIPE_CHARTS === "1";
}

/**
 * If the recipe form's "Draw the recipe chart after saving" box was ticked, draws the
 * chart once the response has gone, so saving doesn't wait for the model.
 */
export function drawChartIfAsked(
  formData: FormData,
  options: { db: Database; userId: string; recipe: ChartRecipe & { id: string } },
): void {
  if (formData.get("drawChart") !== "1" || !recipeChartsEnabled()) return;
  const { db, userId, recipe } = options;
  waitUntil(
    drawRecipeChartAfterSave({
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
