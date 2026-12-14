import { ArrowRight, BookPlus } from "lucide-react";
import { Suspense, useCallback, useMemo } from "react";
import { Await, Form } from "react-router";

import { Link } from "~/components/link";
import { PantriBrand } from "~/components/pantri-brand";
import { RecipeChart } from "~/components/recipes/recipe-chart";
import {
  type CookViewChart,
  type CookViewRecipe,
  RecipeCookView,
} from "~/components/recipes/recipe-cook-view";
import { RecipeCoverImage } from "~/components/recipes/recipe-cover";
import { OriginalRecipeLabel } from "~/components/recipes/recipe-original-photos";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Select } from "~/components/ui/select";
import { capitalizeFirst } from "~/lib/display-case";
import { pantryPath } from "~/lib/pantry-path";
import type { RecipeChartPlan } from "~/lib/recipe-chart";
import {
  SHARE_OG_IMAGE_HEIGHT,
  SHARE_OG_IMAGE_WIDTH,
  type SharedRecipePayload,
  sharedRecipeDescription,
} from "~/lib/recipe-share";

import { formatRecipeSource } from "~/lib/recipe-source";

import type { Route } from "./+types/share.$token";

export { action, loader } from "./share.$token.server";

/** Short browser hint only — do not edge-cache HTML so unshare is immediate. */
const SHARE_CACHE_CONTROL = "private, no-cache";

function toCookRecipe(token: string, recipe: SharedRecipePayload): CookViewRecipe {
  return {
    id: `shared:${token}`,
    name: recipe.name,
    description: recipe.description,
    link: recipe.link,
    servings: recipe.servings,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
  };
}

export function headers() {
  return {
    "Cache-Control": SHARE_CACHE_CONTROL,
  };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData?.recipe) {
    return [{ title: "Recipe · Pantri" }];
  }

  const { recipe, url, imageUrl } = loaderData;
  const name = capitalizeFirst(recipe.name);
  const title = `${name} · Pantri`;
  const description = sharedRecipeDescription(recipe);

  return [
    { title },
    { name: "description", content: description },
    { tagName: "link" as const, rel: "canonical", href: url },
    { property: "og:site_name", content: "Pantri" },
    { property: "og:locale", content: "en_GB" },
    { property: "og:title", content: name },
    { property: "og:description", content: description },
    { property: "og:type", content: "article" },
    { property: "og:url", content: url },
    { property: "og:image", content: imageUrl },
    { property: "og:image:alt", content: name },
    { property: "og:image:width", content: String(SHARE_OG_IMAGE_WIDTH) },
    { property: "og:image:height", content: String(SHARE_OG_IMAGE_HEIGHT) },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: name },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: imageUrl },
    { name: "twitter:image:alt", content: name },
  ];
}

export default function SharedRecipePage({ loaderData, actionData }: Route.ComponentProps) {
  const { recipe, coverUrl, token, save } = loaderData;
  const cookRecipe = toCookRecipe(token, recipe);
  const chart = useSharedChart(loaderData.chart);
  const sharePath = `/r/${token}`;

  return (
    <>
      <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-4 pb-[calc(var(--fixed-bottom-bar,calc(5.5rem+env(safe-area-inset-bottom)))+1rem)] pt-5 sm:px-6">
        <header className="mb-6 flex flex-col gap-5">
          <PantriBrand iconClassName="size-7" titleClassName="text-base tracking-[0.16em]" />
          <RecipeCoverImage className="lg:aspect-[16/9] lg:h-auto" src={coverUrl} />
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Shared recipe
            </p>
            <h1 className="text-2xl font-semibold leading-snug tracking-tight sm:text-[1.75rem]">
              {capitalizeFirst(recipe.name)}
            </h1>
            <p className="text-sm text-muted-foreground">{sharedRecipeMeta(recipe)}</p>
          </div>
        </header>

        <RecipeCookView
          original={
            recipe.link || formatRecipeSource(recipe.book, recipe.page) ? (
              <OriginalRecipeLabel book={recipe.book} link={recipe.link} page={recipe.page} />
            ) : undefined
          }
          chart={chart}
          recipe={cookRecipe}
        />
      </main>

      {/* Who's looking (and where they could save it) streams in after the recipe. */}
      <Suspense fallback={null}>
        <Await errorElement={null} resolve={save}>
          {({ signedIn, pantries, homePantryId, existing }) => (
            <ShareImportDock
              defaultPantryId={homePantryId ?? pantries[0]?.id ?? ""}
              error={actionData?.error}
              existing={existing}
              pantries={pantries}
              sharePath={sharePath}
              signedIn={signedIn}
            />
          )}
        </Await>
      </Suspense>
    </>
  );
}

type SharedChart = Promise<{ plan: RecipeChartPlan; version: number } | null>;

/**
 * The shared recipe's chart, read-only: the List / Chart switch shows only if the
 * owner's recipe has an up-to-date chart, and nothing here ever asks for one to be drawn.
 */
function useSharedChart(saved: SharedChart): CookViewChart {
  return useMemo(
    () => ({
      enabled: saved.then((state) => state !== null),
      onShow: () => {},
      render: (ingredients) => (
        <Suspense fallback={null}>
          <Await errorElement={null} resolve={saved}>
            {(state) =>
              state ? (
                <RecipeChart ingredients={ingredients} plan={state.plan} version={state.version} />
              ) : null
            }
          </Await>
        </Suspense>
      ),
    }),
    [saved],
  );
}

/**
 * Publishes the fixed dock's height as --fixed-bottom-bar, so the page's padding and the
 * cook view's sticky step bar clear it whatever the dock is showing.
 */
function useFixedBottomBarHeight() {
  return useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--fixed-bottom-bar", `${node.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--fixed-bottom-bar");
    };
  }, []);
}

function ShareImportDock({
  signedIn,
  pantries,
  defaultPantryId,
  existing,
  sharePath,
  error,
}: {
  signedIn: boolean;
  pantries: Array<{ id: string; name: string }>;
  defaultPantryId: string;
  existing: { pantryId: string; recipeId: string } | null;
  sharePath: string;
  error?: string;
}) {
  const dockRef = useFixedBottomBarHeight();

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
      ref={dockRef}
    >
      <div className="mx-auto flex w-full max-w-xl flex-col gap-2 px-4 py-3 sm:px-6">
        {existing ? (
          <>
            <p className="text-xs text-muted-foreground">Already in your pantry</p>
            <Button asChild className="w-full justify-between" size="lg">
              <Link to={pantryPath(existing.pantryId, `recipes/${existing.recipeId}`)}>
                Open in Pantri
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </>
        ) : null}

        {!existing && !signedIn ? (
          <>
            <p className="text-xs text-muted-foreground">
              Copy this recipe into your pantry to cook and shop from it.
            </p>
            <Button asChild className="w-full justify-between" size="lg">
              <Link to={`/login?next=${encodeURIComponent(sharePath)}`}>
                Sign in to add
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </>
        ) : null}

        {!existing && signedIn && pantries.length === 0 ? (
          <>
            <p className="text-xs text-muted-foreground">
              Create a pantry first, then come back to add this recipe.
            </p>
            <Button asChild className="w-full justify-between" size="lg">
              <Link to="/pantries">
                Create a pantry
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </>
        ) : null}

        {!existing && signedIn && pantries.length > 0 ? (
          <Form className="flex flex-col gap-2" method="post">
            <input name="intent" type="hidden" value="import" />
            {pantries.length === 1 ? (
              <>
                <input name="pantryId" type="hidden" value={pantries[0].id} />
                <p className="text-xs text-muted-foreground">
                  Save a copy to <span className="text-foreground">{pantries[0].name}</span>
                </p>
              </>
            ) : (
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <Label className="text-xs text-muted-foreground" htmlFor="import-pantry">
                    Add to
                  </Label>
                  <Select
                    defaultValue={defaultPantryId}
                    id="import-pantry"
                    name="pantryId"
                    required
                  >
                    {pantries.map((pantry) => (
                      <option key={pantry.id} value={pantry.id}>
                        {pantry.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button className="shrink-0" size="lg" type="submit">
                  <BookPlus className="size-4" />
                  Add
                </Button>
              </div>
            )}
            {pantries.length === 1 ? (
              <Button className="w-full justify-between" size="lg" type="submit">
                Add to my pantry
                <BookPlus className="size-4" />
              </Button>
            ) : null}
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </Form>
        ) : null}
      </div>
    </div>
  );
}

function sharedRecipeMeta(recipe: SharedRecipePayload) {
  const parts: string[] = [];
  if (recipe.servings) parts.push(`Serves ${recipe.servings}`);
  parts.push(
    `${recipe.ingredients.length} ingredient${recipe.ingredients.length === 1 ? "" : "s"}`,
  );
  return parts.join(" · ");
}
