import { Check, ChevronDown, Copy, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { ShoppingGotItSection } from "~/components/shopping/shopping-got-it-section";
import { TickRow } from "~/components/shopping/tick-row";
import { useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { CardList, CardListItem } from "~/components/ui/card-list";
import { Input } from "~/components/ui/input";
import { Menu } from "~/components/ui/menu";
import { capitalizeFirst } from "~/lib/display-case";
import { submitShoppingMutation } from "~/lib/offline/submit-shopping-mutation";
import { pantryPath } from "~/lib/pantry-path";
import { isOnTheList, lastBoughtLabel, type Regular, type RegularStatus } from "~/lib/regulars";
import { cn } from "~/lib/utils";

/** Every Regulars change posts to the Menu route, through the outbox like the rest of the list. */
function submitRegulars(pantryId: string, fields: Record<string, string>) {
  return submitShoppingMutation({ pantryId, action: pantryPath(pantryId, "shopping"), fields });
}

function setStatus(pantryId: string, item: Regular, status: RegularStatus) {
  if (item.status === status) return;
  void submitRegulars(pantryId, { intent: "set-regular-status", id: item.id, status });
}

/** Move between Regulars and Sometimes, or remove. */
function ItemOptions({ pantryId, item }: { pantryId: string; item: Regular }) {
  const name = capitalizeFirst(item.name);
  const sometimes = item.frequency === "sometimes";
  return (
    <Menu
      items={[
        {
          label: sometimes ? "Move to Regulars" : "Move to Sometimes",
          onSelect: () => {
            void submitRegulars(pantryId, {
              intent: "set-regular-frequency",
              id: item.id,
              frequency: sometimes ? "every" : "sometimes",
            });
          },
        },
        {
          label: "Remove",
          icon: <Trash2 aria-hidden />,
          destructive: true,
          onSelect: () => {
            void submitRegulars(pantryId, { intent: "remove-regular", id: item.id });
          },
        },
      ]}
      label={`Options for ${name}`}
      trigger={<MoreHorizontal aria-hidden className="size-4" />}
      triggerClassName="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}

/** On the list: the same tick as every other line. Ticked means dealt with. */
function ListRow({ pantryId, item }: { pantryId: string; item: Regular }) {
  return (
    <div className="flex items-center gap-1">
      <TickRow
        checked={item.status === "bought"}
        name={capitalizeFirst(item.name)}
        onToggle={(next) => setStatus(pantryId, item, next ? "bought" : "needed")}
      />
      <ItemOptions item={item} pantryId={pantryId} />
    </div>
  );
}

/** On the Sometimes shelf: + puts it on this shop's list. */
function ShelfRow({ pantryId, item, now }: { pantryId: string; item: Regular; now: number }) {
  const name = capitalizeFirst(item.name);
  return (
    <div className="flex items-center gap-1">
      <button
        aria-label={`Add ${name} to this shop`}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setStatus(pantryId, item, "needed")}
        type="button"
      >
        <span className="flex size-9 shrink-0 items-center justify-center text-primary">
          <Plus aria-hidden className="size-5" />
        </span>
        <span className="min-w-0 flex-1 py-1">
          <span className="block text-base leading-snug break-words">{name}</span>
          <span className="block text-xs text-muted-foreground">
            {capitalizeFirst(lastBoughtLabel(item.lastBoughtAt, now))}
          </span>
        </span>
      </button>
      <ItemOptions item={item} pantryId={pantryId} />
    </div>
  );
}

function AddRegularForm({ pantryId, onAdd }: { pantryId: string; onAdd: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <form
      className="flex items-center gap-2 pt-2 pb-0.5"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = String(new FormData(form).get("name") ?? "").trim();
        if (!name) return;
        void submitRegulars(pantryId, {
          intent: "add-regular",
          id: crypto.randomUUID(),
          name,
          frequency: "every",
        });
        onAdd();
        form.reset();
        inputRef.current?.focus();
      }}
    >
      <Input
        aria-label="New regular"
        className="min-w-0 flex-1"
        name="name"
        placeholder="Add a regular"
        ref={inputRef}
        required
      />
      <Button
        aria-label="Add regular"
        className="size-10 shrink-0 rounded-xl [&_svg]:size-5"
        size="icon"
        type="submit"
      >
        <Plus />
      </Button>
    </form>
  );
}

/**
 * Regulars on the Menu: a Usual suspects that never leaves. It reads like a recipe row: tick
 * off what you don't need before the shop and the rest in it, then ↺ Untick all for the next
 * one. Sometimes items wait on a shelf until + puts them on this shop's list.
 */
export function RegularsCard({
  pantryId,
  regulars,
  pinnedRecipes,
}: {
  pantryId: string;
  regulars: Regular[];
  /** Offered as a starting point while Regulars is empty (e.g. "Usual suspects"). */
  pinnedRecipes: { id: string; name: string }[];
}) {
  const { toast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const now = Date.now();
  const panelId = "regulars-panel";
  const empty = regulars.length === 0;
  const open = expanded || empty;

  const onList = regulars.filter(isOnTheList);
  const toBuy = onList.filter((item) => item.status !== "bought");
  const gotIt = onList.filter((item) => item.status === "bought");
  const shelf = regulars.filter((item) => !isOnTheList(item));
  const meta = empty
    ? "Things you buy most shops"
    : toBuy.length > 0
      ? `${toBuy.length} to buy`
      : "Got everything";

  function untickAll() {
    const statuses = Object.fromEntries(regulars.map((item) => [item.id, item.status]));
    void submitRegulars(pantryId, { intent: "regulars-fresh-start", at: String(Date.now()) });
    toast({
      title: "Regulars unticked",
      message: "Ready for the next shop.",
      action: {
        label: "Undo",
        onClick: () => {
          void submitRegulars(pantryId, {
            intent: "restore-regulars",
            statuses: JSON.stringify(statuses),
            freshStartAt: "",
          });
        },
      },
    });
  }

  return (
    // overflow-visible: an item's ⋯ menu opens below it, past the card's edge for the last one.
    <CardList className="overflow-visible rounded-xl">
      <CardListItem>
        <div className="flex items-center gap-1 py-2 pr-1.5 pl-1.5">
          <button
            aria-controls={open ? panelId : undefined}
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} regulars`}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
            disabled={empty}
            onClick={() => setExpanded((current) => !current)}
            type="button"
          >
            <span className="flex size-9 shrink-0 items-center justify-center text-muted-foreground">
              <ChevronDown
                aria-hidden
                className={cn("size-4 transition-transform", !open && "-rotate-90")}
              />
            </span>
            <span className="min-w-0 flex-1 py-1">
              <span className="block text-base font-medium leading-snug">Regulars</span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                {!empty && toBuy.length === 0 ? (
                  <Check aria-hidden className="size-3 text-primary" strokeWidth={3} />
                ) : null}
                {meta}
              </span>
            </span>
          </button>
        </div>
        {open ? (
          <div className="pr-1.5 pb-2 pl-10" id={panelId}>
            {empty ? (
              <div className="flex flex-col gap-2 pr-1 pb-1">
                <p className="text-sm text-muted-foreground">
                  Always on the Menu, so you never add them again. Tick off what you don't need, and
                  untick them all for the next shop.
                </p>
                {pinnedRecipes.map((recipe) => (
                  <Button
                    className="justify-start gap-2"
                    key={recipe.id}
                    onClick={() => {
                      // Stay open once the items arrive, rather than closing on them.
                      setExpanded(true);
                      void submitRegulars(pantryId, {
                        intent: "copy-regulars-from-recipe",
                        recipeId: recipe.id,
                      });
                    }}
                    type="button"
                    variant="outline"
                  >
                    <Copy aria-hidden className="size-4" />
                    Copy items from {capitalizeFirst(recipe.name)}
                  </Button>
                ))}
              </div>
            ) : null}
            {toBuy.map((item) => (
              <ListRow item={item} key={item.id} pantryId={pantryId} />
            ))}
            {shelf.length > 0 ? (
              <div className="mt-2">
                <p className="pt-1 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Sometimes
                </p>
                {shelf.map((item) => (
                  <ShelfRow item={item} key={item.id} now={now} pantryId={pantryId} />
                ))}
              </div>
            ) : null}
            {gotIt.length > 0 ? (
              <ShoppingGotItSection count={gotIt.length} onResetAll={untickAll}>
                {gotIt.map((item) => (
                  <ListRow item={item} key={item.id} pantryId={pantryId} />
                ))}
              </ShoppingGotItSection>
            ) : null}
            <AddRegularForm onAdd={() => setExpanded(true)} pantryId={pantryId} />
          </div>
        ) : null}
      </CardListItem>
    </CardList>
  );
}
