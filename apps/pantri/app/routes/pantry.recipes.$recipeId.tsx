import { Camera, ImageOff, MoreHorizontal, Pencil, Pin, Trash2 } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Await,
  type ShouldRevalidateFunctionArgs,
  useFetcher,
  useLocation,
  useNavigate,
  useRevalidator,
  useRouteLoaderData,
} from "react-router";

import { BackLink } from "~/components/back-header";
import { ConfirmSheet } from "~/components/confirm-sheet";
import { RecipeChart } from "~/components/recipes/recipe-chart";
import { type CookViewChart, RecipeCookView } from "~/components/recipes/recipe-cook-view";
import { RecipeCoverImage, useRecipeCover } from "~/components/recipes/recipe-cover";
import { RecipeOriginalPhotos } from "~/components/recipes/recipe-original-photos";
import { ShareRecipeButton } from "~/components/recipes/share-recipe-button";
import { ShoppingOfflineBanner } from "~/components/shopping/offline-banner";
import { useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { CountBadge } from "~/components/ui/count-badge";
import { Menu, type MenuItem } from "~/components/ui/menu";
import { capitalizeFirst } from "~/lib/display-case";
import { findHomeRecipe, findHomeShopping, forgetHomeRecipe } from "~/lib/home-recipes-cache";
import { enqueueAddRecipeToShopping } from "~/lib/offline/add-recipe-to-shopping";
import {
  loadOfflineShoppingSnapshot,
  writeSnapshotBaseAndApply,
} from "~/lib/offline/hydrate-shopping";
import { readRecipeFromSnapshot, upsertRecipeInSnapshot } from "~/lib/offline/recipes-snapshot";
import { submitShoppingMutation } from "~/lib/offline/submit-shopping-mutation";
import { deserializeShoppingRecipes } from "~/lib/offline/types";
import { useShoppingLocalState } from "~/lib/offline/use-shopping-local";
import { pantryPath } from "~/lib/pantry-path";
import { recipeBackLink } from "~/lib/recipe-back-link";
import { type RecipeChartPlan, sameRecipeChartSource } from "~/lib/recipe-chart";
import type { OddBit, RecipeIngredient } from "~/lib/recipe-schema";
import { countShoppingCopiesByRecipe, shoppingCopiesLabel } from "~/lib/shopping-copies";
import { cn } from "~/lib/utils";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

import type { Route as PantryRoute } from "./+types/pantry";
import type { Route } from "./+types/pantry.recipes.$recipeId";

export { action, loader } from "./pantry.recipes.$recipeId.server";

/** Keep the server's copy for offline use. */
function persistFromServer(
  pantryId: string,
  data: Awaited<ReturnType<Route.ClientLoaderArgs["serverLoader"]>>,
) {
  upsertRecipeInSnapshot(data.recipe).catch(() => {});
  Promise.resolve(data.shopping)
    .then((shopping) => writeSnapshotBaseAndApply(pantryId, shopping))
    .catch(() => {});
}

/** A promise handed to the page, which may never read it: its failure isn't left unhandled. */
function handed<T>(promise: Promise<T>) {
  promise.catch(() => {});
  return promise;
}

export async function clientLoader({ serverLoader, params }: Route.ClientLoaderArgs) {
  const pantryId = params.pantryId;
  const recipeId = params.recipeId;
  const fromServer = serverLoader();
  fromServer.then(
    (data) => persistFromServer(pantryId, data),
    () => {},
  );

  // Opened from the home page: show the copy it already loaded, at once. It's as fresh as
  // the server's: the home page reloads on changes from other devices, on coming back to
  // the app and on reconnecting, and this device's own changes drop it (clientAction).
  const cached = findHomeRecipe(pantryId, recipeId);
  if (cached) {
    return {
      recipe: cached,
      pantryId,
      cover: cached.coverPhotoId ? { id: cached.coverPhotoId } : null,
      // Only the server has the original's photos.
      photos: handed(fromServer.then((data) => data.photos)),
      shopping: findHomeShopping(pantryId) ?? handed(fromServer.then((data) => data.shopping)),
      // The server's chart fits the server's copy of the recipe. Drawn with this copy's
      // ingredients it would label the wrong ones if the two differ (changed on another
      // device since the home page loaded): say so instead, and stop using this copy.
      chart: handed(
        fromServer.then(async (data) => {
          const chart = await data.chart;
          if (!chart || sameRecipeChartSource(cached, data.recipe)) return chart;
          forgetHomeRecipe(pantryId, recipeId);
          return { ...chart, plan: null, outdated: true };
        }),
      ),
    };
  }

  try {
    return await fromServer;
  } catch (error) {
    const recipe = await readRecipeFromSnapshot(pantryId, recipeId);
    if (!recipe) throw error;
    const offline = await loadOfflineShoppingSnapshot(pantryId).catch(() => null);
    return {
      recipe,
      pantryId,
      // Photos are only served online.
      photos: [],
      cover: null,
      shopping: {
        shoppingRecipes: offline ? deserializeShoppingRecipes(offline.applied.shoppingRecipes) : [],
        oddBits: offline?.applied.oddBits ?? [],
      },
      // Charts are made and kept on the server.
      chart: Promise.resolve(null),
    };
  }
}
clientLoader.hydrate = true;

/** A change made here (pin, cover, share, photos): the home page's copy is out of date. */
export async function clientAction({ serverAction, params }: Route.ClientActionArgs) {
  forgetHomeRecipe(params.pantryId, params.recipeId);
  return serverAction();
}

/** Making a chart changes nothing else on the page: the fetcher's reply is the chart. */
export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formData?.get("intent") === "make-chart") return false;
  return defaultShouldRevalidate;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    { title: loaderData?.recipe.name ? `${loaderData.recipe.name} · Pantri` : "Recipe · Pantri" },
  ];
}

export default function RecipeDetailPage({ loaderData }: Route.ComponentProps) {
  const { recipe, pantryId, cover } = loaderData;
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const back = recipeBackLink(location.state, pantryId);
  const chart = useRecipeChart(loaderData.chart, pantryPath(pantryId, `recipes/${recipe.id}`));
  // From the pantry layout, so it's known on the first render: the switch never pops in.
  const chartsEnabled =
    useRouteLoaderData<PantryRoute.ComponentProps["loaderData"]>("routes/pantry")?.recipeCharts ===
    true;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const pinFetcher = useFetcher<{ pinned?: boolean; error?: string }>();
  const pendingPinned = pinFetcher.formData?.get("pinned");
  // Optimistic while saving; falls back to the loader value if the request fails.
  const pinned = pendingPinned != null ? pendingPinned === "true" : recipe.pinned === true;
  const pinError = pinFetcher.state === "idle" ? pinFetcher.data?.error : undefined;
  const displayName = capitalizeFirst(recipe.name);
  const coverPhoto = useRecipeCover({ pantryId, cover, recipeName: displayName });

  useEffect(() => {
    if (pinError) toast({ title: displayName, message: pinError });
  }, [pinError, displayName, toast]);

  function togglePinned() {
    pinFetcher.submit({ intent: "set-pinned", pinned: String(!pinned) }, { method: "post" });
  }

  const menuItems: MenuItem[] = [
    {
      label: pinned ? "Unpin from top" : "Pin to top",
      icon: <Pin className={cn(pinned && "fill-current")} />,
      onSelect: togglePinned,
    },
    ...(coverPhoto.hasCover
      ? [
          { label: "Change photo", icon: <Camera />, onSelect: coverPhoto.choose },
          { label: "Remove photo", icon: <ImageOff />, onSelect: coverPhoto.remove },
        ]
      : []),
    {
      label: "Edit recipe",
      icon: <Pencil />,
      onSelect: () => navigate(pantryPath(pantryId, `recipes/${recipe.id}/edit`)),
    },
    { label: "Delete…", icon: <Trash2 />, destructive: true, onSelect: () => setDeleteOpen(true) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <ShoppingOfflineBanner pantryId={pantryId} />
      <header className="flex flex-col gap-3 pt-1">
        <div className="flex items-center justify-between gap-3">
          <BackLink label={back.label} to={back.to} />
          {coverPhoto.hasCover ? null : (
            <button
              className="-my-2 ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={coverPhoto.choose}
              type="button"
            >
              <Camera aria-hidden className="size-4" />
              Add a photo
            </button>
          )}
          {coverPhoto.input}
        </div>
        <RecipeCoverImage
          savedSrc={coverPhoto.savedSrc}
          src={coverPhoto.src}
          uploading={coverPhoto.uploading}
        />
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-6">
          <h1 className="flex items-start gap-2 text-2xl font-extrabold leading-tight tracking-tight lg:flex-1 lg:text-3xl">
            {pinned ? (
              <Pin
                aria-label="Pinned"
                className="mt-1.5 size-5 shrink-0 fill-current text-primary"
                role="img"
              />
            ) : null}
            <span className="min-w-0 break-words">{displayName}</span>
          </h1>
          <div className="flex items-center gap-2 lg:shrink-0">
            {/* The menu (for the "on list" count) may still be on its way. */}
            <Suspense
              fallback={<AddToListButton count={null} pantryId={pantryId} recipe={recipe} />}
            >
              <Await
                errorElement={<AddToListButton count={null} pantryId={pantryId} recipe={recipe} />}
                resolve={loaderData.shopping}
              >
                {(menu) => <AddToListWithCount menu={menu} pantryId={pantryId} recipe={recipe} />}
              </Await>
            </Suspense>
            <ShareRecipeButton
              className="h-11 rounded-xl px-4"
              isShared={Boolean(recipe.shareToken)}
              recipeId={recipe.id}
              recipeName={recipe.name}
              shareToken={recipe.shareToken}
              shareUpdatedAt={recipe.updatedAt}
            />
            <Menu
              items={menuItems}
              label="More recipe actions"
              trigger={<MoreHorizontal aria-hidden className="size-5" />}
              triggerClassName="flex size-11 shrink-0 items-center justify-center rounded-xl border border-input bg-background hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>
      </header>

      <ConfirmSheet
        confirmLabel="Delete recipe"
        description={`Delete "${displayName}"?`}
        destructive
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
        title="Delete recipe"
      />

      <RecipeCookView
        doneTo={back.to}
        key={recipe.id}
        original={
          // The original's photos stream in after the recipe shows.
          <Suspense fallback={<OriginalPhotos photos={[]} recipe={recipe} />}>
            <Await
              errorElement={<OriginalPhotos photos={[]} recipe={recipe} />}
              resolve={loaderData.photos}
            >
              {(photos) => <OriginalPhotos photos={photos} recipe={recipe} />}
            </Await>
          </Suspense>
        }
        recipe={recipe}
        chart={chartsEnabled ? chart : undefined}
      />
    </div>
  );
}

type SavedChart = Promise<{
  plan: RecipeChartPlan | null;
  version: number;
  /** The page shows an older copy of the recipe than the chart was checked against. */
  outdated?: boolean;
} | null>;
type ChartFetcherData = { chart?: RecipeChartPlan; chartVersion?: number; chartError?: string };

/**
 * The cook view's chart: the saved one, or one the server is making. A chart is
 * made when the person switches to it (see `onShow`), not when the page loads.
 *
 * The fetcher is keyed by recipe: this page stays mounted when you go from one
 * recipe to another, and an unkeyed fetcher would carry the last recipe's chart
 * over (and so never ask for the next one).
 */
function useRecipeChart(saved: SavedChart, recipePath: string): CookViewChart {
  const fetcher = useFetcher<ChartFetcherData>({ key: `recipe-chart:${recipePath}` });
  const revalidator = useRevalidator();
  // The saved chart a draw was asked for. Switching to Chart again (Chart, List, Chart)
  // before it has loaded mustn't ask again: each draw is an AI call. A new recipe or a
  // reload brings a new promise.
  const askedFor = useRef<SavedChart | null>(null);
  const make = () =>
    fetcher.submit({ intent: "make-chart" }, { method: "post", action: recipePath });

  return {
    onShow: () => {
      if (fetcher.data?.chart || fetcher.state !== "idle" || askedFor.current === saved) return;
      askedFor.current = saved;
      saved.then(
        (state) => {
          if (state && !state.plan && !state.outdated) make();
        },
        () => make(),
      );
    },
    render: (ingredients) => (
      <RecipeChartPanel
        fetcher={fetcher}
        ingredients={ingredients}
        onReload={() => revalidator.revalidate()}
        onRetry={make}
        saved={saved}
      />
    ),
  };
}

function RecipeChartPanel({
  ingredients,
  saved,
  fetcher,
  onRetry,
  onReload,
}: {
  ingredients: RecipeIngredient[];
  saved: SavedChart;
  fetcher: ReturnType<typeof useFetcher<ChartFetcherData>>;
  onRetry: () => void;
  onReload: () => void;
}) {
  const made = fetcher.data?.chart;
  if (made) {
    return (
      <RecipeChart ingredients={ingredients} plan={made} version={fetcher.data?.chartVersion} />
    );
  }
  if (fetcher.state !== "idle") return <ChartMessage>Drawing the chart…</ChartMessage>;
  const error = fetcher.data?.chartError;
  if (error) return <ChartMessage onRetry={onRetry}>{error}</ChartMessage>;

  return (
    <Suspense fallback={<ChartMessage>Loading the chart…</ChartMessage>}>
      <Await
        errorElement={<ChartMessage onRetry={onRetry}>Couldn't load the chart.</ChartMessage>}
        resolve={saved}
      >
        {(state) =>
          state?.outdated ? (
            <ChartMessage actionLabel="Reload" onRetry={onReload}>
              This recipe has changed since the page opened.
            </ChartMessage>
          ) : state?.plan ? (
            <RecipeChart ingredients={ingredients} plan={state.plan} version={state.version} />
          ) : (
            // Switching to Chart starts one; this is only seen if that didn't happen.
            <ChartMessage actionLabel="Draw the chart" onRetry={onRetry}>
              No chart for this recipe yet.
            </ChartMessage>
          )
        }
      </Await>
    </Suspense>
  );
}

function ChartMessage({
  children,
  onRetry,
  actionLabel = "Try again",
}: {
  children: string;
  onRetry?: () => void;
  actionLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
      <p className="m-0">{children}</p>
      {onRetry ? (
        <Button className="h-10 rounded-xl" onClick={onRetry} type="button" variant="outline">
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

type RecipeRecordOf = Route.ComponentProps["loaderData"]["recipe"];

function OriginalPhotos({ recipe, photos }: { recipe: RecipeRecordOf; photos: { id: string }[] }) {
  return (
    <RecipeOriginalPhotos
      book={recipe.book}
      link={recipe.link}
      page={recipe.page}
      pantryId={recipe.pantryId}
      photos={photos}
    />
  );
}

type MenuData = { shoppingRecipes: ShoppingRecipeRecord[]; oddBits: OddBit[] };

/** Add to list, counting the copies already on the menu (local-first, with queued adds). */
function AddToListWithCount({
  menu,
  pantryId,
  recipe,
}: {
  menu: MenuData;
  pantryId: string;
  recipe: RecipeRecordOf;
}) {
  const shopping = useShoppingLocalState(pantryId, {
    recipes: menu.shoppingRecipes,
    oddBits: menu.oddBits,
  });
  const count = useMemo(
    () => countShoppingCopiesByRecipe(shopping.recipes).get(recipe.id) ?? 0,
    [shopping.recipes, recipe.id],
  );
  // Once the on-device list is read, so the badge doesn't pop in as if one had just been added.
  return (
    <AddToListButton count={shopping.ready ? count : null} pantryId={pantryId} recipe={recipe} />
  );
}

/** `count` is null while the menu isn't known yet: no badge. */
function AddToListButton({
  count,
  pantryId,
  recipe,
}: {
  count: number | null;
  pantryId: string;
  recipe: RecipeRecordOf;
}) {
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const displayName = capitalizeFirst(recipe.name);

  function addToShopping() {
    if (adding) return;
    const nextCount = count === null ? null : count + 1;
    setAdding(true);
    void enqueueAddRecipeToShopping({ pantryId, recipe })
      .then(({ name, shoppingRecipeId }) => {
        toast({
          title: `Added ${capitalizeFirst(name)}`,
          message: nextCount === null ? "Added to the menu" : shoppingCopiesLabel(nextCount),
          action: {
            label: "Undo",
            onClick: () => {
              void submitShoppingMutation({
                pantryId,
                action: pantryPath(pantryId, "shopping"),
                fields: { intent: "remove-recipe", shoppingRecipeId },
              });
            },
          },
        });
      })
      .catch(() => {
        toast({ title: displayName, message: "Could not queue add to shopping." });
      })
      .finally(() => {
        setAdding(false);
      });
  }

  return (
    <Button
      aria-busy={adding || undefined}
      aria-label={
        count ? `Add to shopping list again, ${count} already on the list` : "Add to shopping list"
      }
      className="relative h-11 min-w-0 flex-1 rounded-xl lg:flex-none lg:px-5"
      disabled={adding}
      onClick={addToShopping}
      type="button"
    >
      Add to list
      {count === null ? null : (
        <CountBadge
          className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-foreground px-1.5 text-xs font-bold text-primary"
          count={count}
        />
      )}
    </Button>
  );
}
