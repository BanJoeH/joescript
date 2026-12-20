import { BookOpen, Check, ChevronDown, ExternalLink, Plus, ShoppingCart, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link } from "~/components/link";
import { QuantityInput } from "~/components/recipes/quantity-input";
import { DockActionSlot, ShellSlotFill, useHasShellSlot } from "~/components/shell-slot";
import { RegularsSection } from "~/components/shopping/regulars";
import { ShoppingGotItSection } from "~/components/shopping/shopping-got-it-section";
import { TickRow } from "~/components/shopping/tick-row";
import { Button } from "~/components/ui/button";
import { CardList, CardListItem } from "~/components/ui/card-list";
import { Input } from "~/components/ui/input";
import { Pill } from "~/components/ui/pill";
import { capitalizeFirst } from "~/lib/display-case";
import { useHomeTab } from "~/lib/home-tab-switch";
import { cancelPendingOddBitAdd, queuedOddBitAddIds } from "~/lib/offline/outbox";
import { submitShoppingMutation } from "~/lib/offline/submit-shopping-mutation";
import type { RegularsPull } from "~/lib/offline/types";
import { useShoppingLocalState } from "~/lib/offline/use-shopping-local";
import { pantryPath } from "~/lib/pantry-path";
import { RECIPE_BACK_TO_MENU } from "~/lib/recipe-back-link";
import type { OddBit } from "~/lib/recipe-schema";
import { isOnTheList } from "~/lib/regulars";
import {
  countToBuy,
  groupWeekRecipes,
  refsToToggle,
  type WeekIngredient,
  type WeekRecipe,
  weekIngredientQuantity,
} from "~/lib/shopping-week";
import { splitIndexedByPurchased } from "~/lib/split-purchased";
import { formatPillQuantity } from "~/lib/units";
import { cn } from "~/lib/utils";
import type { ShoppingRecipeRecord } from "~/services/shopping.service";

/** Name (with any notes) and quantity, shown apart so the quantity can be a pill. */
function lineParts(item: {
  name: string;
  amount: number | null;
  unit: string | null;
  notes?: string | null;
}) {
  const notes = item.notes?.trim();
  return {
    name: capitalizeFirst(notes ? `${item.name} (${notes})` : item.name),
    quantity: item.amount != null ? formatPillQuantity(item.amount, item.unit) : null,
  };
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
    <TickRow
      checked={ingredient.purchased}
      {...lineParts(ingredient)}
      quantity={weekIngredientQuantity(ingredient)}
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
      className="flex items-center gap-2 pt-1 pb-0.5"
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
    // Same columns as a recipe row: a 36px lead (checkbox here, chevron there),
    // the name, then a 40px button, so the two lists line up.
    <div className="flex items-center gap-1">
      <TickRow
        checked={bit.purchased}
        {...lineParts(bit)}
        onToggle={(next) => {
          void submitShoppingMutation({
            pantryId,
            action,
            fields: { intent: "toggle-odd-bit", id: bit.id, purchased: String(next) },
          });
        }}
      />
      <Button
        aria-label={`Remove ${capitalizeFirst(bit.name)}`}
        className="size-10 shrink-0 text-muted-foreground"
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
  regulars: RegularsPull;
  /** Offered as a starting point while Regulars is empty. */
  pinnedRecipes: { id: string; name: string }[];
  pantryId: string;
};

export function ShoppingListView({
  recipes,
  oddBits,
  regulars,
  pinnedRecipes,
  pantryId,
}: ShoppingListViewProps) {
  const action = pantryPath(pantryId, "shopping");
  const local = useShoppingLocalState(pantryId, { recipes, oddBits, regulars });
  const viewRecipes = local.recipes;
  const viewOddBits = local.oddBits;
  const queuedAddIds = useMemo(() => queuedOddBitAddIds(local.outbox), [local.outbox]);
  const weekRecipes = useMemo(() => groupWeekRecipes(viewRecipes), [viewRecipes]);
  const toBuyCount = useMemo(
    () => countToBuy(viewRecipes, viewOddBits, local.regulars),
    [viewRecipes, viewOddBits, local.regulars],
  );
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const isEmpty =
    viewRecipes.length === 0 && viewOddBits.length === 0 && !local.regulars.some(isOnTheList);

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

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h2 className="pt-1 text-xl font-extrabold uppercase tracking-[0.08em] lg:flex lg:min-h-11 lg:items-center">
        Menu
      </h2>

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
      ) : (
        // Only when no recipes are planned: the way in is otherwise the Recipes tab.
        <Link
          className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/40 text-base font-medium text-muted-foreground hover:border-primary/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          to={pantryPath(pantryId, "recipes")}
        >
          <Plus aria-hidden className="size-5" />
          Add a recipe
        </Link>
      )}

      <RegularsSection
        freshStartAt={local.regularsFreshStartAt}
        pantryId={pantryId}
        pinnedRecipes={pinnedRecipes}
        regulars={local.regulars}
      />

      <section aria-labelledby="odd-bits-heading" className="flex flex-col gap-2">
        <h3
          className="pt-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground"
          id="odd-bits-heading"
        >
          Odd bits
        </h3>
        <CardList className="rounded-xl">
          <CardListItem className="py-2 pr-1.5 pl-1.5">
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

      <StartShopping empty={isEmpty} pantryId={pantryId} toBuyCount={toBuyCount} />
    </div>
  );
}

/**
 * On a phone, Start shopping joins the top of the dock as one floating panel, while the
 * Menu tab is showing. On desktop it's pinned to the bottom, the list fading out behind it.
 */
function StartShopping({
  empty,
  pantryId,
  toBuyCount,
}: {
  /** Nothing on the list: no button (in the dock it tucks away rather than vanishing). */
  empty: boolean;
  pantryId: string;
  toBuyCount: number;
}) {
  const inDock = useHasShellSlot(DockActionSlot);
  // Follows a tab switch at once, ahead of the URL.
  const menuShowing = useHomeTab(pantryId) === "shopping";
  const link = (className: string) => (
    <Link
      className={cn(
        "pointer-events-auto flex items-center justify-center gap-2 bg-primary font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
      to={pantryPath(pantryId, "shopping/sorted")}
    >
      <ShoppingCart aria-hidden className="size-5" />
      {toBuyCount > 0 ? `Start shopping · ${toBuyCount} to buy` : "Start shopping"}
    </Link>
  );

  return (
    <>
      {inDock ? (
        // Kept in the dock on both home tabs, tucked away on Recipes or an empty list, so
        // swiping between them slides it in and out.
        <ShellSlotFill shown={menuShowing && !empty} slot={DockActionSlot}>
          {link("h-12 whitespace-nowrap rounded-[1.25rem] px-5 text-sm")}
        </ShellSlotFill>
      ) : null}
      {empty ? null : (
        <div
          className={cn(
            "pointer-events-none sticky bottom-0 z-10 mt-auto -mx-1 bg-linear-to-t from-background from-60% to-transparent px-1 pt-8 pb-2",
            inDock && "hidden md:block",
          )}
        >
          {link("h-12 rounded-xl text-base shadow-lg")}
        </div>
      )}
      {/* Room at the end for the dock's taller panel while Start shopping sits in it (the
          shell's room only covers the plain dock). */}
      {inDock && !empty ? <div aria-hidden className="h-14 shrink-0 md:hidden" /> : null}
    </>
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
          <span className="min-w-0 flex-1 py-1">
            <span className="block text-base font-medium leading-snug break-words">{name}</span>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              {recipe.toBuyCount === 0 && recipe.ingredients.length > 0 ? (
                <Check aria-hidden className="size-3 text-primary" strokeWidth={3} />
              ) : null}
              {meta}
            </span>
          </span>
          {copyCount > 1 ? <Pill className="ml-1">×{copyCount}</Pill> : null}
        </button>
        {cookPath ? (
          <Button
            asChild
            className="size-10 shrink-0 text-muted-foreground"
            size="icon"
            variant="ghost"
          >
            <Link aria-label={`Open ${name}`} state={RECIPE_BACK_TO_MENU} to={cookPath}>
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
        <div className="pr-[3.125rem] pb-2 pl-10" id={panelId}>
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
