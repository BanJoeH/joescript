import { Camera, ChevronDown, Pin, Plus, Search, ShoppingCart } from "lucide-react";
import { matchSorter } from "match-sorter";
import { useDeferredValue, useMemo, useState } from "react";

import { Link } from "~/components/link";
import { useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { CardList, CardListItem } from "~/components/ui/card-list";
import { Input } from "~/components/ui/input";
import { capitalizeFirst } from "~/lib/display-case";
import { enqueueAddRecipeToShopping } from "~/lib/offline/add-recipe-to-shopping";
import { submitShoppingMutation } from "~/lib/offline/submit-shopping-mutation";
import { useShoppingLocalState } from "~/lib/offline/use-shopping-local";
import { pantryPath } from "~/lib/pantry-path";
import type { OddBit } from "~/lib/recipe-schema";
import { countShoppingCopiesByRecipe, shoppingCopiesLabel } from "~/lib/shopping-copies";
import { formatIngredientLabel } from "~/lib/units";
import { cn } from "~/lib/utils";
import type { RecipeRecord } from "~/services/recipes.service";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

export type RecipesListViewProps = {
  recipes: RecipeRecord[];
  pantryId: string;
  /** This week's list, used to show how many copies of each recipe are on it. */
  shoppingRecipes: ShoppingRecipeRecord[];
  oddBits: OddBit[];
};

function filterRecipes(recipes: RecipeRecord[], query: string) {
  const trimmed = query.trim();
  if (!trimmed) {
    return [...recipes].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }

  return matchSorter(recipes, trimmed, {
    keys: [
      "name",
      (recipe) => recipe.ingredients.map((ingredient) => ingredient.name),
      (recipe) =>
        recipe.ingredients
          .map((ingredient) => ingredient.notes)
          .filter((notes): notes is string => Boolean(notes)),
    ],
  });
}

export function RecipesListView({
  recipes,
  pantryId,
  shoppingRecipes,
  oddBits,
}: RecipesListViewProps) {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [addingIds, setAddingIds] = useState<Set<string>>(() => new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const deferredQuery = useDeferredValue(query);
  const filteredRecipes = useMemo(
    () => filterRecipes(recipes, deferredQuery),
    [recipes, deferredQuery],
  );
  // Offline snapshots saved before pinning existed have no `pinned` field.
  const pinnedRecipes = filteredRecipes.filter((recipe) => recipe.pinned === true);
  const otherRecipes = filteredRecipes.filter((recipe) => recipe.pinned !== true);
  // Local-first view of the list, so counts include adds that are still queued offline.
  const shopping = useShoppingLocalState(pantryId, { recipes: shoppingRecipes, oddBits });
  const copies = useMemo(() => countShoppingCopiesByRecipe(shopping.recipes), [shopping.recipes]);

  function toggleExpanded(recipeId: string) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(recipeId)) next.delete(recipeId);
      else next.add(recipeId);
      return next;
    });
  }

  function addToShopping(recipe: RecipeRecord) {
    if (addingIds.has(recipe.id)) return;
    const nextCount = (copies.get(recipe.id) ?? 0) + 1;
    setAddingIds((current) => new Set(current).add(recipe.id));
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
        toast({ title: recipe.name, message: "Could not queue add to shopping." });
      })
      .finally(() => {
        setAddingIds((current) => {
          const next = new Set(current);
          next.delete(recipe.id);
          return next;
        });
      });
  }

  function renderRow(recipe: RecipeRecord, pinned: boolean) {
    const count = copies.get(recipe.id) ?? 0;
    const adding = addingIds.has(recipe.id);
    const expanded = expandedIds.has(recipe.id);
    const panelId = `recipe-ingredients-${recipe.id}`;

    return (
      <CardListItem key={recipe.id}>
        <div className="flex items-center gap-1 py-2 pr-2.5 pl-1.5">
          <button
            aria-controls={panelId}
            aria-expanded={expanded}
            aria-label={`${expanded ? "Hide" : "Show"} ingredients for ${recipe.name}`}
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => toggleExpanded(recipe.id)}
            type="button"
          >
            <ChevronDown
              aria-hidden
              className={cn("size-4 transition-transform", !expanded && "-rotate-90")}
            />
          </button>
          <Link
            className="flex min-h-11 min-w-0 flex-1 items-center rounded-sm text-base font-medium leading-snug hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            prefetch="intent"
            to={pantryPath(pantryId, `recipes/${recipe.id}`)}
          >
            {pinned ? (
              <Pin
                aria-label="Pinned"
                className="mr-2 size-4 shrink-0 fill-current text-primary"
                role="img"
              />
            ) : null}
            {capitalizeFirst(recipe.name)}
          </Link>
          <Button
            aria-busy={adding || undefined}
            aria-label={
              count > 0
                ? `Add ${recipe.name} to shopping again, ${count} already on the list`
                : `Add ${recipe.name} to shopping`
            }
            className="relative size-11 shrink-0 rounded-xl [&_svg]:size-5"
            disabled={adding}
            onClick={() => addToShopping(recipe)}
            size="icon"
            type="button"
            variant="outline"
          >
            <ShoppingCart className="size-5" />
            {count > 0 ? (
              <span
                aria-hidden
                className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground"
              >
                {count}
              </span>
            ) : null}
          </Button>
        </div>
        {expanded ? (
          <div className="pr-4 pb-3 pl-11" id={panelId}>
            {recipe.ingredients.length === 0 ? (
              <p className="text-sm text-muted-foreground">No ingredients</p>
            ) : (
              <ul className="space-y-1">
                {[...recipe.ingredients]
                  .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
                  .map((ingredient) => (
                    <li
                      className="text-sm text-muted-foreground"
                      key={[
                        ingredient.name,
                        ingredient.amount ?? "",
                        ingredient.unit ?? "",
                        ingredient.notes ?? "",
                      ].join("|")}
                    >
                      {capitalizeFirst(formatIngredientLabel(ingredient))}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        ) : null}
      </CardListItem>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Phones: title and buttons, then search below. Desktop: one row. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-4 pt-1">
        <h2 className="flex-1 text-xl font-extrabold uppercase tracking-[0.08em] lg:flex-none">
          Recipes
        </h2>
        {recipes.length > 0 ? (
          <div className="relative order-last w-full lg:order-none lg:ml-auto lg:w-auto lg:min-w-0 lg:max-w-80 lg:flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Search recipes"
              autoComplete="off"
              className="h-11 rounded-xl bg-card pl-10"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search recipes"
              type="search"
              value={query}
            />
          </div>
        ) : null}
        <div className="flex shrink-0 items-center gap-2">
          <Button
            aria-label="Import from photos"
            asChild
            className="size-11 [&_svg]:size-5"
            variant="outline"
          >
            <Link to={pantryPath(pantryId, "recipes/import-photos")}>
              <Camera className="size-5" />
            </Link>
          </Button>
          <Button asChild className="h-11 rounded-xl px-4">
            <Link to={pantryPath(pantryId, "recipes/new")}>
              <Plus className="size-4" /> New
            </Link>
          </Button>
        </div>
      </div>

      {recipes.length === 0 ? (
        <CardList>
          <CardListItem className="px-4 py-3 text-sm text-muted-foreground">
            No recipes yet.
          </CardListItem>
        </CardList>
      ) : filteredRecipes.length === 0 ? (
        <CardList>
          <CardListItem className="px-4 py-3 text-sm text-muted-foreground">
            No recipes match “{query.trim()}”.
          </CardListItem>
        </CardList>
      ) : (
        <div className="flex flex-col gap-3">
          {pinnedRecipes.length > 0 ? (
            <CardList aria-label="Pinned recipes" className="rounded-xl" role="group">
              {pinnedRecipes.map((recipe) => renderRow(recipe, true))}
            </CardList>
          ) : null}
          {otherRecipes.length > 0 ? (
            <CardList className="rounded-xl">
              {otherRecipes.map((recipe) => renderRow(recipe, false))}
            </CardList>
          ) : null}
        </div>
      )}
    </div>
  );
}
