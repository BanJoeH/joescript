import { BookOpen, ChevronDown, ExternalLink, Plus, ShoppingCart, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { ConfirmSheet } from "~/components/confirm-sheet";
import { Link } from "~/components/link";
import { QuantityInput } from "~/components/recipes/quantity-input";
import { ShoppingGotItSection } from "~/components/shopping/shopping-got-it-section";
import { Button } from "~/components/ui/button";
import { CardList, CardListItem } from "~/components/ui/card-list";
import { Input } from "~/components/ui/input";
import { capitalizeFirst } from "~/lib/display-case";
import { cancelPendingOddBitAdd, queuedOddBitAddIds } from "~/lib/offline/outbox";
import { submitShoppingMutation } from "~/lib/offline/submit-shopping-mutation";
import { useShoppingLocalState } from "~/lib/offline/use-shopping-local";
import { pantryPath } from "~/lib/pantry-path";
import type { OddBit } from "~/lib/recipe-schema";
import {
  countToBuy,
  groupWeekRecipes,
  refsToToggle,
  type WeekIngredient,
  type WeekRecipe,
} from "~/lib/shopping-week";
import { splitIndexedByPurchased } from "~/lib/split-purchased";
import { formatIngredientLabel } from "~/lib/units";
import { cn } from "~/lib/utils";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

function IngredientCheckbox({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-sm px-1 py-1 text-sm hover:bg-accent/50">
      <input
        checked={checked}
        className="size-4 shrink-0 accent-primary"
        onChange={(event) => onToggle(event.target.checked)}
        type="checkbox"
      />
      <span className={cn(checked && "text-muted-foreground line-through")}>
        {capitalizeFirst(label)}
      </span>
    </label>
  );
}

function WeekIngredientRow({
  action,
  pantryId,
  ingredient,
}: {
  action: string;
  pantryId: string;
  ingredient: WeekIngredient;
}) {
  return (
    <IngredientCheckbox
      checked={ingredient.purchased}
      label={formatIngredientLabel(ingredient)}
      onToggle={(next) => {
        // Copies of a recipe share one row here, so tick it on each copy.
        for (const ref of refsToToggle(ingredient, next)) {
          void submitShoppingMutation({
            pantryId,
            action,
            fields: {
              intent: "toggle-ingredient",
              shoppingRecipeId: ref.shoppingRecipeId,
              ingredientId: ref.ingredientId,
              purchased: String(next),
            },
          });
        }
      }}
    />
  );
}

function AddOddBitForm({ action, pantryId }: { action: string; pantryId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const quantityInputRef = useRef<HTMLInputElement>(null);
  const [addCycle, setAddCycle] = useState(0);
  const [quantity, setQuantity] = useState<{ amount: number | null; unit: string | null }>({
    amount: null,
    unit: null,
  });

  return (
    <form
      action={action}
      className="flex items-center gap-2"
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = String(new FormData(form).get("name") ?? "").trim();
        if (!name) return;

        const formData = new FormData(form);
        formData.set("id", crypto.randomUUID());
        const fields = Object.fromEntries(formData.entries()) as Record<string, string>;
        void submitShoppingMutation({ pantryId, action, fields });
        setQuantity({ amount: null, unit: null });
        setAddCycle((cycle) => cycle + 1);
        requestAnimationFrame(() => {
          formRef.current?.reset();
          quantityInputRef.current?.focus();
        });
      }}
      ref={formRef}
    >
      <input name="intent" type="hidden" value="add-odd-bit" />
      <QuantityInput
        amount={quantity.amount}
        autoFocus={addCycle > 0}
        className="w-24 shrink-0"
        inputRef={quantityInputRef}
        key={`odd-bit-qty-${addCycle}`}
        onChange={setQuantity}
        placeholder="Qty"
        unit={quantity.unit}
      />
      <input name="amount" type="hidden" value={quantity.amount ?? ""} />
      <input name="unit" type="hidden" value={quantity.unit ?? ""} />
      <Input
        aria-label="Name"
        className="min-w-0 flex-1"
        name="name"
        placeholder="Add an odd bit"
        required
      />
      <Button
        aria-label="Add odd bit"
        className="size-10 shrink-0 rounded-xl [&_svg]:size-5"
        onTouchEnd={(event) => {
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        size="icon"
        type="submit"
      >
        <Plus />
      </Button>
    </form>
  );
}

function OddBitRow({
  action,
  pantryId,
  bit,
  onRemove,
}: {
  action: string;
  pantryId: string;
  bit: OddBit;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">
        <IngredientCheckbox
          checked={bit.purchased}
          label={formatIngredientLabel(bit)}
          onToggle={(next) => {
            void submitShoppingMutation({
              pantryId,
              action,
              fields: {
                intent: "toggle-odd-bit",
                id: bit.id,
                purchased: String(next),
              },
            });
          }}
        />
      </div>
      <Button
        aria-label={`Remove ${capitalizeFirst(bit.name)}`}
        className="size-9 shrink-0 text-muted-foreground"
        onClick={onRemove}
        size="icon"
        type="button"
        variant="ghost"
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}

export type ShoppingListViewProps = {
  recipes: ShoppingRecipeRecord[];
  oddBits: OddBit[];
  pantryId: string;
};

export function ShoppingListView({ recipes, oddBits, pantryId }: ShoppingListViewProps) {
  const action = pantryPath(pantryId, "shopping");
  const local = useShoppingLocalState(pantryId, { recipes, oddBits });
  const viewRecipes = local.recipes;
  const viewOddBits = local.oddBits;
  const queuedAddIds = useMemo(() => queuedOddBitAddIds(local.outbox), [local.outbox]);
  const weekRecipes = useMemo(() => groupWeekRecipes(viewRecipes), [viewRecipes]);
  const toBuyCount = useMemo(
    () => countToBuy(viewRecipes, viewOddBits),
    [viewRecipes, viewOddBits],
  );
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const [clearOpen, setClearOpen] = useState(false);
  const isEmpty = viewRecipes.length === 0 && viewOddBits.length === 0;

  const { toBuy: oddBitsToBuy, gotIt: oddBitsGotIt } = splitIndexedByPurchased(viewOddBits);

  function toggleExpanded(key: string) {
    setExpandedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function removeOddBit(bit: OddBit) {
    if (queuedAddIds.has(bit.id)) {
      void cancelPendingOddBitAdd(pantryId, bit.id);
      return;
    }
    void submitShoppingMutation({
      pantryId,
      action,
      fields: { intent: "remove-odd-bit", id: bit.id },
    });
  }

  function clearWeek() {
    for (const recipe of viewRecipes) {
      void submitShoppingMutation({
        pantryId,
        action,
        fields: { intent: "remove-recipe", shoppingRecipeId: recipe.id },
      });
    }
    for (const bit of viewOddBits) removeOddBit(bit);
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between gap-3 pt-1">
        <h2 className="text-xl font-extrabold uppercase tracking-[0.08em]">Menu</h2>
        <Button
          className="h-11 rounded-xl px-4"
          disabled={isEmpty}
          onClick={() => setClearOpen(true)}
          type="button"
          variant="outline"
        >
          Clear menu
        </Button>
      </div>

      <ConfirmSheet
        confirmLabel="Clear menu"
        description="Remove every recipe and odd bit from the menu?"
        destructive
        onConfirm={clearWeek}
        onOpenChange={setClearOpen}
        open={clearOpen}
        title="Clear menu"
      />

      {weekRecipes.length > 0 ? (
        <CardList className="rounded-xl">
          {weekRecipes.map((recipe) => (
            <RecipeRow
              action={action}
              expanded={expandedKeys.has(recipe.key)}
              key={recipe.key}
              onToggleExpanded={() => toggleExpanded(recipe.key)}
              pantryId={pantryId}
              recipe={recipe}
            />
          ))}
        </CardList>
      ) : null}

      <Link
        className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm font-medium text-muted-foreground hover:border-primary/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        to={pantryPath(pantryId, "recipes")}
      >
        <Plus aria-hidden className="size-4" />
        Add a recipe
      </Link>

      <section aria-labelledby="odd-bits-heading" className="flex flex-col gap-2">
        <h3
          className="px-1 pt-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground"
          id="odd-bits-heading"
        >
          Odd bits
        </h3>
        <CardList className="rounded-xl">
          <CardListItem className="space-y-2 px-3 py-3">
            {oddBitsToBuy.map(({ item: bit }) => (
              <OddBitRow
                action={action}
                bit={bit}
                key={bit.id}
                onRemove={() => removeOddBit(bit)}
                pantryId={pantryId}
              />
            ))}
            {oddBitsGotIt.length > 0 ? (
              <ShoppingGotItSection
                count={oddBitsGotIt.length}
                onResetAll={() => {
                  void submitShoppingMutation({
                    pantryId,
                    action,
                    fields: { intent: "clear-odd-bits-purchased" },
                  });
                }}
              >
                {oddBitsGotIt.map(({ item: bit }) => (
                  <OddBitRow
                    action={action}
                    bit={bit}
                    key={bit.id}
                    onRemove={() => removeOddBit(bit)}
                    pantryId={pantryId}
                  />
                ))}
              </ShoppingGotItSection>
            ) : null}
            <AddOddBitForm action={action} pantryId={pantryId} />
          </CardListItem>
        </CardList>
      </section>

      {isEmpty ? null : (
        // Pinned above the dock; the list fades out behind it.
        <div className="pointer-events-none sticky bottom-0 z-10 mt-auto -mx-1 bg-linear-to-t from-background from-60% to-transparent px-1 pt-8 pb-2">
          <Link
            className="pointer-events-auto flex h-12 items-center justify-center gap-2 rounded-xl bg-primary text-base font-semibold text-primary-foreground shadow-lg hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            to={pantryPath(pantryId, "shopping/sorted")}
          >
            <ShoppingCart aria-hidden className="size-5" />
            {toBuyCount > 0 ? `Start shopping · ${toBuyCount} to buy` : "Start shopping"}
          </Link>
        </div>
      )}
    </div>
  );
}

function RecipeRow({
  action,
  recipe,
  expanded,
  pantryId,
  onToggleExpanded,
}: {
  action: string;
  recipe: WeekRecipe;
  expanded: boolean;
  pantryId: string;
  onToggleExpanded: () => void;
}) {
  const panelId = `shopping-recipe-${recipe.key}`;
  const copyCount = recipe.copies.length;
  const { toBuy, gotIt } = splitIndexedByPurchased(recipe.ingredients);
  const cookPath = recipe.sourceRecipeId
    ? pantryPath(pantryId, `recipes/${recipe.sourceRecipeId}`)
    : null;
  const name = capitalizeFirst(recipe.name);
  const meta =
    recipe.ingredients.length === 0
      ? "No ingredients"
      : recipe.toBuyCount > 0
        ? `${recipe.toBuyCount} to buy`
        : "Got everything";

  function removeOneCopy() {
    // The newest copy goes first, so older ticks are kept.
    const last = recipe.copies[recipe.copies.length - 1];
    if (!last) return;
    void submitShoppingMutation({
      pantryId,
      action,
      fields: { intent: "remove-recipe", shoppingRecipeId: last.id },
    });
  }

  return (
    <CardListItem>
      <div className="flex items-center gap-1 py-2 pr-1.5 pl-1.5">
        <button
          aria-controls={panelId}
          aria-expanded={expanded}
          aria-label={`${expanded ? "Hide" : "Show"} ingredients for ${name}`}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onToggleExpanded}
          type="button"
        >
          <span className="flex size-9 shrink-0 items-center justify-center text-muted-foreground">
            <ChevronDown
              aria-hidden
              className={cn("size-4 transition-transform", !expanded && "-rotate-90")}
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-base font-medium leading-snug">{name}</span>
              {copyCount > 1 ? (
                <span className="shrink-0 rounded-full bg-primary px-1.5 text-xs font-bold leading-5 text-primary-foreground">
                  ×{copyCount}
                </span>
              ) : null}
            </span>
            <span
              className={cn(
                "block text-xs",
                recipe.toBuyCount === 0 && recipe.ingredients.length > 0
                  ? "text-primary"
                  : "text-muted-foreground",
              )}
            >
              {meta}
            </span>
          </span>
        </button>
        {cookPath ? (
          <Button
            asChild
            className="size-10 shrink-0 text-muted-foreground"
            size="icon"
            variant="ghost"
          >
            <Link aria-label={`Open ${name}`} to={cookPath}>
              <BookOpen className="size-4" />
            </Link>
          </Button>
        ) : null}
        <Button
          aria-label={
            copyCount > 1
              ? `Remove one copy of ${name}, ${copyCount} on the list`
              : `Remove ${name} from the menu`
          }
          className="size-10 shrink-0 text-muted-foreground"
          onClick={removeOneCopy}
          size="icon"
          type="button"
          variant="ghost"
        >
          <X className="size-4" />
        </Button>
      </div>
      {expanded ? (
        <div className="space-y-1 pr-4 pb-3 pl-11" id={panelId}>
          {recipe.link ? (
            <a
              className="inline-flex items-center gap-1 truncate px-1 pb-1 text-sm text-muted-foreground hover:underline"
              href={recipe.link}
              rel="noreferrer"
              target="_blank"
            >
              <ExternalLink className="size-3.5 shrink-0" />
              Source
            </a>
          ) : null}
          {toBuy.map(({ item }) => (
            <WeekIngredientRow
              action={action}
              ingredient={item}
              key={item.key}
              pantryId={pantryId}
            />
          ))}
          {gotIt.length > 0 ? (
            <ShoppingGotItSection
              count={gotIt.length}
              onResetAll={() => {
                for (const copy of recipe.copies) {
                  void submitShoppingMutation({
                    pantryId,
                    action,
                    fields: { intent: "clear-recipe-purchased", shoppingRecipeId: copy.id },
                  });
                }
              }}
            >
              {gotIt.map(({ item }) => (
                <WeekIngredientRow
                  action={action}
                  ingredient={item}
                  key={item.key}
                  pantryId={pantryId}
                />
              ))}
            </ShoppingGotItSection>
          ) : null}
        </div>
      ) : null}
    </CardListItem>
  );
}
