import { Camera, ImageOff, MoreHorizontal, Pencil, Pin, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useFetcher, useLocation, useNavigate } from "react-router";

import { BackLink } from "~/components/back-header";
import { ConfirmSheet } from "~/components/confirm-sheet";
import { RecipeCookView } from "~/components/recipes/recipe-cook-view";
import { RecipeCoverImage, useRecipeCover } from "~/components/recipes/recipe-cover";
import { RecipeOriginalPhotos } from "~/components/recipes/recipe-original-photos";
import { ShareRecipeButton } from "~/components/recipes/share-recipe-button";
import { ShoppingOfflineBanner } from "~/components/shopping/offline-banner";
import { useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { CountBadge } from "~/components/ui/count-badge";
import { Menu, type MenuItem } from "~/components/ui/menu";
import { capitalizeFirst } from "~/lib/display-case";
import { findHomeRecipe, findHomeShopping, updateHomeRecipe } from "~/lib/home-recipes-cache";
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
import { countShoppingCopiesByRecipe, shoppingCopiesLabel } from "~/lib/shopping-copies";
import { useSettled } from "~/lib/use-settled";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/pantry.recipes.$recipeId";

export { action, loader } from "./pantry.recipes.$recipeId.server";

/** The recipe this page is showing: loading it again is a revalidation, not an arrival. */
let recipeOnScreen: string | null = null;

/** Keep the server's copy for offline use and for opening the recipe again. */
function persistFromServer(
  pantryId: string,
  data: Awaited<ReturnType<Route.ClientLoaderArgs["serverLoader"]>>,
) {
  updateHomeRecipe(data.recipe);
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

  // Opened from the home page: show the copy it already loaded at once, and swap in the
  // server's when it lands (a change made on another device, the original's photos).
  const cached = recipeOnScreen === recipeId ? null : findHomeRecipe(pantryId, recipeId);
  if (cached) {
    return {
      recipe: cached,
      pantryId,
      cover: cached.coverPhotoId ? { id: cached.coverPhotoId } : null,
      photos: handed(fromServer.then((data) => data.photos)),
      shopping: findHomeShopping(pantryId) ?? handed(fromServer.then((data) => data.shopping)),
      fresh: handed(fromServer.then(({ recipe, cover }) => ({ recipe, cover }))),
    };
  }

  try {
    return { ...(await fromServer), fresh: null };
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
      fresh: null,
    };
  }
}
clientLoader.hydrate = true;

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    { title: loaderData?.recipe.name ? `${loaderData.recipe.name} · Pantri` : "Recipe · Pantri" },
  ];
}

export default function RecipeDetailPage({ loaderData }: Route.ComponentProps) {
  const { pantryId } = loaderData;
  // The copy shown first (from the home page, when opened from it), then the server's.
  const fresh = useSettled("fresh" in loaderData ? loaderData.fresh : null, loaderData.recipe.id);
  const recipe = fresh?.recipe ?? loaderData.recipe;
  const cover = fresh ? fresh.cover : loaderData.cover;
  // Streamed in after the recipe shows.
  const photos = useSettled(loaderData.photos, recipe.id) ?? [];
  const shoppingSeed = useSettled(loaderData.shopping, pantryId);

  useEffect(() => {
    recipeOnScreen = recipe.id;
    return () => {
      if (recipeOnScreen === recipe.id) recipeOnScreen = null;
    };
  }, [recipe.id]);
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const back = recipeBackLink(location.state, pantryId);
  const [adding, setAdding] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const pinFetcher = useFetcher<{ pinned?: boolean; error?: string }>();
  const pendingPinned = pinFetcher.formData?.get("pinned");
  // Optimistic while saving; falls back to the loader value if the request fails.
  const pinned = pendingPinned != null ? pendingPinned === "true" : recipe.pinned === true;
  const pinError = pinFetcher.state === "idle" ? pinFetcher.data?.error : undefined;
  const displayName = capitalizeFirst(recipe.name);
  const coverPhoto = useRecipeCover({ pantryId, cover, recipeName: displayName });

  // Local-first view of the list, so the count includes adds still queued offline.
  const shopping = useShoppingLocalState(
    pantryId,
    { recipes: shoppingSeed?.shoppingRecipes ?? [], oddBits: shoppingSeed?.oddBits ?? [] },
    { enabled: shoppingSeed !== undefined },
  );
  const copyCount = useMemo(
    () => countShoppingCopiesByRecipe(shopping.recipes).get(recipe.id) ?? 0,
    [shopping.recipes, recipe.id],
  );

  useEffect(() => {
    if (pinError) toast({ title: displayName, message: pinError });
  }, [pinError, displayName, toast]);

  function addToShopping() {
    if (adding) return;
    const nextCount = copyCount + 1;
    setAdding(true);
    void enqueueAddRecipeToShopping({ pantryId, recipe })
      .then(({ name, shoppingRecipeId }) => {
        toast({
          title: `Added ${capitalizeFirst(name)}`,
          message: shoppingCopiesLabel(nextCount),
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
            <Button
              aria-busy={adding || undefined}
              aria-label={
                copyCount > 0
                  ? `Add to shopping list again, ${copyCount} already on the list`
                  : "Add to shopping list"
              }
              className="relative h-11 min-w-0 flex-1 rounded-xl lg:flex-none lg:px-5"
              disabled={adding}
              onClick={addToShopping}
              type="button"
            >
              Add to list
              {/* Once the menu's known, so it doesn't pop in as if one had just been added. */}
              {shopping.ready ? (
                <CountBadge
                  className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-foreground px-1.5 text-xs font-bold text-primary"
                  count={copyCount}
                />
              ) : null}
            </Button>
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
          <RecipeOriginalPhotos
            book={recipe.book}
            link={recipe.link}
            page={recipe.page}
            pantryId={pantryId}
            photos={photos}
          />
        }
        recipe={recipe}
      />
    </div>
  );
}
