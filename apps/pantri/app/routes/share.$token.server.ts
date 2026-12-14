import { env } from "cloudflare:workers";
import { redirect } from "react-router";

import { getPantriEnv, getWorkerEnv } from "~/lib/context.server";
import { createDb } from "~/lib/db.server";
import { getString } from "~/lib/forms.server";
import { pantryPath } from "~/lib/pantry-path";
import type { RecipeChartPlan } from "~/lib/recipe-chart";
import {
  buildShareOgImageUrl,
  buildShareUrl,
  getSharedRecipe,
  isShareToken,
  shareCoverPath,
  sharedRecipeToCreateInput,
} from "~/lib/recipe-share";
import { getOptionalPantriSession } from "~/lib/session.server";
import { requirePantriService } from "~/services";
import { getFavoritePantryId, listPantriesForUser } from "~/services/pantries.service";
import { notifyPantryMutation } from "~/services/realtime.server";
import {
  CHART_PROMPT_VERSION,
  type ChartRecipe,
  findSharedRecipeChart,
} from "~/services/recipe-chart.server";
import { recipeChartsEnabled } from "~/services/recipe-chart-background.server";
import { findRecipeByShareTokenForUser } from "~/services/recipe-share-lookup.server";

import type { Route } from "./+types/share.$token";

function homePantryIdFrom(
  pantries: Array<{ id: string }>,
  favoriteId: string | null,
): string | null {
  if (pantries.length === 0) return null;
  if (favoriteId && pantries.some((pantry) => pantry.id === favoriteId)) {
    return favoriteId;
  }
  if (pantries.length === 1) return pantries[0].id;
  return null;
}

export async function loader({ request, params }: Route.LoaderArgs) {
  if (!isShareToken(params.token)) {
    throw new Response("Recipe not found", { status: 404 });
  }

  // Saving a copy is the dock at the bottom: its queries start alongside the recipe's and
  // stream in after the recipe shows.
  const save = loadSaveOptions(request, params.token);
  save.catch(() => {});

  // The recipe's chart (pantri-dev only for now), looked up alongside the shared recipe.
  // The page waits for it, so the List / Chart switch is there from the first paint
  // rather than popping in and moving the page.
  const chartLookup = recipeChartsEnabled()
    ? findSharedRecipeChart(createDb(getPantriEnv()), params.token)
    : null;
  chartLookup?.catch(() => {});

  const shared = await getSharedRecipe(env.RECIPE_SHARES, params.token);
  if (!shared) {
    throw new Response("Recipe not found", { status: 404 });
  }
  // The storage key stays on the server; the page gets the public photo path instead.
  const { coverKey, ...recipe } = shared;
  const coverUrl = coverKey ? shareCoverPath(params.token, recipe.updatedAt) : null;

  const chart = await sharedChart(chartLookup, recipe);

  const baseUrl = env.BETTER_AUTH_URL.replace(/\/+$/, "");

  return {
    recipe,
    coverUrl,
    token: params.token,
    url: buildShareUrl(baseUrl, params.token),
    imageUrl: buildShareOgImageUrl(baseUrl, params.token, recipe.updatedAt),
    save,
    chart,
  };
}

/** The shared recipe's chart, if it has one that matches what was shared; null otherwise. */
async function sharedChart(
  lookup: ReturnType<typeof findSharedRecipeChart> | null,
  recipe: ChartRecipe,
): Promise<{ plan: RecipeChartPlan; version: number } | null> {
  if (!lookup) return null;
  try {
    const plan = await (await lookup)(recipe);
    return plan ? { plan, version: CHART_PROMPT_VERSION } : null;
  } catch (error) {
    // The recipe still shows, without its chart.
    console.error("[pantri:chart] shared load failed", error);
    return null;
  }
}

type SaveOptions = {
  signedIn: boolean;
  pantries: Array<{ id: string; name: string }>;
  homePantryId: string | null;
  existing: { pantryId: string; recipeId: string } | null;
};

/** Who's looking and where they could save it: the session, then three queries at once. */
async function loadSaveOptions(request: Request, token: string): Promise<SaveOptions> {
  const sessionResult = await getOptionalPantriSession(request, getPantriEnv());
  if (!sessionResult) {
    return { signedIn: false, pantries: [], homePantryId: null, existing: null };
  }

  const { session, db } = sessionResult;
  const [pantries, favoriteId, existing] = await Promise.all([
    listPantriesForUser(db, session.user.id),
    getFavoritePantryId(db, session.user.id),
    findRecipeByShareTokenForUser(db, session.user.id, token),
  ]);

  return {
    signedIn: true,
    pantries,
    homePantryId: homePantryIdFrom(pantries, favoriteId),
    existing,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  if (!isShareToken(params.token)) {
    throw new Response("Recipe not found", { status: 404 });
  }

  const sharePath = `/r/${params.token}`;
  const formData = await request.formData();
  const intent = getString(formData, "intent");

  if (intent !== "import") {
    return { error: "Unknown action." };
  }

  const sessionResult = await getOptionalPantriSession(request, getPantriEnv());
  if (!sessionResult) {
    throw redirect(`/login?next=${encodeURIComponent(sharePath)}`);
  }

  const recipe = await getSharedRecipe(env.RECIPE_SHARES, params.token);
  if (!recipe) {
    throw new Response("Recipe not found", { status: 404 });
  }

  const pantryId = getString(formData, "pantryId");
  const { pantri, context } = await requirePantriService(request, getPantriEnv(), pantryId);

  try {
    const created = await pantri.recipes.create(sharedRecipeToCreateInput(recipe));
    if (recipe.coverKey) {
      // The photo comes too; if copying it fails, the recipe still imports without it.
      await pantri.photos.copyCover(created.id, recipe.coverKey).catch((error) => {
        console.error("Could not copy shared recipe photo", error);
      });
    }
    await notifyPantryMutation(context, getWorkerEnv());
    throw redirect(pantryPath(context.pantryId, `recipes/${created.id}`));
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      error: error instanceof Error ? error.message : "Could not import recipe.",
    };
  }
}
