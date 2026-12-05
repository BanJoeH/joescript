import { ChevronLeft, ExternalLink, MoreHorizontal, Pencil, Pin, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useFetcher, useLocation, useNavigate } from "react-router";

import { ConfirmSheet } from "~/components/confirm-sheet";
import { Link } from "~/components/link";
import { RecipeCookView } from "~/components/recipes/recipe-cook-view";
import { RecipeOriginalPhotos } from "~/components/recipes/recipe-original-photos";
import { ShareRecipeButton } from "~/components/recipes/share-recipe-button";
import { ShoppingOfflineBanner } from "~/components/shopping/offline-banner";
import { useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { Menu, type MenuItem } from "~/components/ui/menu";
import { useCookFocus } from "~/lib/cook-focus";
import { capitalizeFirst } from "~/lib/display-case";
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
import { cn } from "~/lib/utils";

import type { Route } from "./+types/pantry.recipes.$recipeId";

export { action, loader } from "./pantry.recipes.$recipeId.server";

export async function clientLoader({ serverLoader, params }: Route.ClientLoaderArgs) {
  const pantryId = params.pantryId;
  const recipeId = params.recipeId;
  try {
    const data = await serverLoader();
    try {
      await upsertRecipeInSnapshot(data.recipe);
    } catch {
      // Keep serving loader data even if IDB write fails.
    }
    try {
      const applied = await writeSnapshotBaseAndApply(pantryId, {
        shoppingRecipes: data.shoppingRecipes,
        oddBits: data.oddBits,
      });
      return {
        ...data,
        shoppingRecipes: deserializeShoppingRecipes(applied.shoppingRecipes),
        oddBits: applied.oddBits,
      };
    } catch {
      return data;
    }
  } catch (error) {
    const recipe = await readRecipeFromSnapshot(pantryId, recipeId);
    if (!recipe) throw error;
    const offline = await loadOfflineShoppingSnapshot(pantryId).catch(() => null);
    return {
      recipe,
      pantryId,
      // Page photos are only served online.
      photos: [],
      shoppingRecipes: offline ? deserializeShoppingRecipes(offline.applied.shoppingRecipes) : [],
      oddBits: offline?.applied.oddBits ?? [],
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
  const { recipe, pantryId, photos, shoppingRecipes, oddBits } = loaderData;
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const back = recipeBackLink(location.state, pantryId);
  const cookFocus = useCookFocus();
  const focused = cookFocus?.focused ?? false;
  const [adding, setAdding] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const pinFetcher = useFetcher<{ pinned?: boolean; error?: string }>();
  const pendingPinned = pinFetcher.formData?.get("pinned");
  // Optimistic while saving; falls back to the loader value if the request fails.
  const pinned = pendingPinned != null ? pendingPinned === "true" : recipe.pinned === true;
  const pinError = pinFetcher.state === "idle" ? pinFetcher.data?.error : undefined;
  const displayName = capitalizeFirst(recipe.name);

  // Local-first view of the list, so the count includes adds still queued offline.
  const shopping = useShoppingLocalState(pantryId, { recipes: shoppingRecipes, oddBits });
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
    {
      label: "Edit recipe",
      icon: <Pencil />,
      onSelect: () => navigate(pantryPath(pantryId, `recipes/${recipe.id}/edit`)),
    },
    ...(recipe.link
      ? [{ label: "Open source", icon: <ExternalLink />, href: recipe.link, external: true }]
      : []),
    { label: "Delete…", icon: <Trash2 />, destructive: true, onSelect: () => setDeleteOpen(true) },
  ];

  return (
    <div className={cn("flex flex-col", focused ? "h-full min-h-0 gap-0" : "gap-4")}>
      {!focused ? <ShoppingOfflineBanner pantryId={pantryId} /> : null}
      {!focused ? (
        <header className="flex flex-col gap-3 pt-1">
          <Link
            className="-ml-1 inline-flex w-fit items-center gap-0.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            to={back.to}
          >
            <ChevronLeft aria-hidden className="size-4" />
            {back.label}
          </Link>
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
                {copyCount > 0 ? (
                  <span
                    aria-hidden
                    className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-foreground px-1.5 text-xs font-bold text-primary"
                  >
                    {copyCount}
                  </span>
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
      ) : null}

      <ConfirmSheet
        confirmLabel="Delete recipe"
        description={`Delete "${displayName}"?`}
        destructive
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
        title="Delete recipe"
      />

      <RecipeCookView
        className={focused ? "min-h-0 flex-1" : undefined}
        original={<RecipeOriginalPhotos pantryId={pantryId} photos={photos} />}
        recipe={recipe}
        wideLayout
      />
    </div>
  );
}
