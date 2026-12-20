import {
  Check,
  ChevronDown,
  CircleMinus,
  Copy,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { createContext, useContext, useRef, useState } from "react";

import { type ConfirmFormProps, ConfirmSheet } from "~/components/confirm-sheet";
import { useToast } from "~/components/toast";
import { Button } from "~/components/ui/button";
import { CardList, CardListItem } from "~/components/ui/card-list";
import { Input } from "~/components/ui/input";
import { Menu } from "~/components/ui/menu";
import { capitalizeFirst } from "~/lib/display-case";
import { submitShoppingMutation } from "~/lib/offline/submit-shopping-mutation";
import { pantryPath } from "~/lib/pantry-path";
import {
  boughtToday,
  freshStartLabel,
  lastBoughtLabel,
  type Regular,
  type RegularFrequency,
  type RegularStatus,
  shouldNudgeFreshStart,
} from "~/lib/regulars";
import { cn } from "~/lib/utils";

/** Every Regulars change posts to the Menu route, through the outbox like the rest of the list. */
export function submitRegulars(pantryId: string, fields: Record<string, string>) {
  return submitShoppingMutation({ pantryId, action: pantryPath(pantryId, "shopping"), fields });
}

export function setRegularStatus(pantryId: string, item: Regular, status: RegularStatus) {
  if (item.status === status) return;
  void submitRegulars(pantryId, { intent: "set-regular-status", id: item.id, status });
}

/**
 * Start fresh: the button, the "Fresh start Thu 12 Dec" line (a nudge once it looks
 * overdue), the check before undoing a shop in progress, and Undo. Used on the Menu and
 * in the shop.
 */
export function RegularsFreshStart({
  pantryId,
  regulars,
  freshStartAt,
  className,
}: {
  pantryId: string;
  regulars: Regular[];
  freshStartAt: number | null;
  className?: string;
}) {
  const { toast } = useToast();
  const [confirming, setConfirming] = useState(false);
  const now = Date.now();
  const nudge = shouldNudgeFreshStart(regulars, freshStartAt, now);

  function startFresh() {
    const statuses = Object.fromEntries(regulars.map((item) => [item.id, item.status]));
    const previousAt = freshStartAt;
    void submitRegulars(pantryId, { intent: "regulars-fresh-start", at: String(Date.now()) });
    toast({
      title: "Fresh start",
      message: "Regulars are back to the start of a shop.",
      action: {
        label: "Undo",
        onClick: () => {
          void submitRegulars(pantryId, {
            intent: "restore-regulars",
            statuses: JSON.stringify(statuses),
            freshStartAt: previousAt != null ? String(previousAt) : "",
          });
        },
      },
    });
  }

  function request() {
    if (boughtToday(regulars, Date.now())) setConfirming(true);
    else startFresh();
  }

  if (regulars.length === 0) return null;

  return (
    <div className={cn("flex items-center gap-2", className)}>
      {nudge ? (
        <button
          className="min-w-0 flex-1 truncate text-left text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={request}
          type="button"
        >
          Start fresh for this shop?
        </button>
      ) : (
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {freshStartLabel(freshStartAt)}
        </span>
      )}
      <Button
        className="shrink-0 gap-1.5"
        onClick={request}
        size="sm"
        type="button"
        variant="outline"
      >
        <RotateCcw aria-hidden className="size-3.5" />
        Start fresh
      </Button>
      <ConfirmSubmit
        value={() => {
          setConfirming(false);
          startFresh();
        }}
      >
        <ConfirmSheet
          FormComponent={OutboxConfirmForm}
          confirmLabel="Start fresh"
          description="Some regulars were ticked as bought today. Starting fresh puts them back on the list."
          intent="regulars-fresh-start"
          onOpenChange={setConfirming}
          open={confirming}
          title="Start fresh mid-shop?"
        />
      </ConfirmSubmit>
    </div>
  );
}

/** What the confirm sheet's form does: Start fresh through the outbox, not a navigation. */
const ConfirmSubmit = createContext<() => void>(() => {});

function OutboxConfirmForm({ className, children }: ConfirmFormProps) {
  const onConfirm = useContext(ConfirmSubmit);
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm();
      }}
    >
      {children}
    </form>
  );
}

const ACTION_CLASS =
  "flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The buttons that change a regular for this shop, the same on the Menu and in the shop.
 * No ticks: a tick only ever means bought. Needed: ⊖ not needed. Maybe: + add, × dismiss.
 * Skipped: + add back. Bought: none.
 */
export function RegularShopActions({ pantryId, item }: { pantryId: string; item: Regular }) {
  const name = capitalizeFirst(item.name);
  const add =
    item.status === "maybe" || item.status === "skipped" ? (
      <button
        aria-label={item.status === "skipped" ? `Add ${name} back` : `Add ${name} to this shop`}
        className={cn(ACTION_CLASS, "text-primary")}
        onClick={() => setRegularStatus(pantryId, item, "needed")}
        title={item.status === "skipped" ? "Add back" : "Add to this shop"}
        type="button"
      >
        <Plus aria-hidden className="size-5" />
      </button>
    ) : null;
  const dismiss =
    item.status === "maybe" ? (
      <button
        aria-label={`${name} not needed this shop`}
        className={cn(ACTION_CLASS, "text-muted-foreground hover:text-foreground")}
        onClick={() => setRegularStatus(pantryId, item, "skipped")}
        title="Not this shop"
        type="button"
      >
        <X aria-hidden className="size-4" />
      </button>
    ) : null;
  const notNeeded =
    item.status === "needed" ? (
      <button
        aria-label={`${name} not needed this shop`}
        className={cn(ACTION_CLASS, "text-muted-foreground hover:text-foreground")}
        onClick={() => setRegularStatus(pantryId, item, "skipped")}
        title="Not needed this shop"
        type="button"
      >
        <CircleMinus aria-hidden className="size-4.5" />
      </button>
    ) : null;
  return (
    <>
      {add}
      {dismiss}
      {notNeeded}
    </>
  );
}

function RegularRow({ pantryId, item, now }: { pantryId: string; item: Regular; now: number }) {
  const onList = item.status === "needed" || item.status === "bought";
  const name = capitalizeFirst(item.name);
  const detail =
    item.status === "bought"
      ? "Bought"
      : item.status === "skipped"
        ? "Not this shop"
        : item.status === "maybe"
          ? `Maybe · ${lastBoughtLabel(item.lastBoughtAt, now)}`
          : null;

  return (
    <div className="flex items-center gap-1">
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center">
        {item.status === "bought" ? (
          // Bought: the same saffron tick as everywhere else.
          <span className="flex size-6 items-center justify-center rounded-full border-2 border-primary bg-primary text-primary-foreground">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
        ) : onList ? (
          <span className="size-2 rounded-full bg-primary" />
        ) : (
          <span className="size-6 rounded-full border-2 border-dashed border-muted-foreground/40" />
        )}
      </span>
      <span className="min-h-11 min-w-0 flex-1 py-1.5">
        <span
          className={cn(
            "block text-base leading-snug break-words",
            !onList && "text-muted-foreground",
            item.status === "bought" && "text-muted-foreground line-through",
          )}
        >
          {name}
        </span>
        {detail ? <span className="block text-xs text-muted-foreground">{detail}</span> : null}
      </span>
      <RegularShopActions item={item} pantryId={pantryId} />
      <Menu
        items={[
          ...(["every", "sometimes"] as RegularFrequency[]).map((frequency) => ({
            label: frequency === "every" ? "Every shop" : "Now and then",
            icon:
              item.frequency === frequency ? <Check aria-hidden /> : <span className="size-4" />,
            onSelect: () => {
              if (item.frequency === frequency) return;
              void submitRegulars(pantryId, {
                intent: "set-regular-frequency",
                id: item.id,
                frequency,
              });
            },
          })),
          {
            label: "Remove from regulars",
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
    </div>
  );
}

function AddRegularForm({ pantryId }: { pantryId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <form
      className="flex items-center gap-2 pt-1 pb-0.5"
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

function summary(regulars: Regular[]) {
  const onList = regulars.filter(
    (item) => item.status === "needed" || item.status === "bought",
  ).length;
  const maybe = regulars.filter((item) => item.status === "maybe").length;
  const parts = [`${onList} on the list`];
  if (maybe > 0) parts.push(`${maybe} maybe`);
  return parts.join(" · ");
}

/** The Regulars section on the Menu: the check before a shop. */
export function RegularsSection({
  pantryId,
  regulars,
  freshStartAt,
  pinnedRecipes,
}: {
  pantryId: string;
  regulars: Regular[];
  freshStartAt: number | null;
  /** Offered as a starting point while Regulars is empty (e.g. "Usual suspects"). */
  pinnedRecipes: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const now = Date.now();
  const panelId = "regulars-panel";
  const empty = regulars.length === 0;

  return (
    <section aria-labelledby="regulars-heading" className="flex flex-col gap-2">
      <h3
        className="pt-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground"
        id="regulars-heading"
      >
        Regulars
      </h3>
      <RegularsFreshStart freshStartAt={freshStartAt} pantryId={pantryId} regulars={regulars} />
      <CardList className="rounded-xl">
        {empty ? (
          <CardListItem className="flex flex-col gap-2 px-3 py-3">
            <p className="text-sm text-muted-foreground">
              Things you buy most shops, outside any recipe. They're on the list each shop without
              adding them again.
            </p>
            {pinnedRecipes.map((recipe) => (
              <Button
                className="justify-start gap-2"
                key={recipe.id}
                onClick={() => {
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
            <AddRegularForm pantryId={pantryId} />
          </CardListItem>
        ) : (
          <CardListItem className="py-1 pr-1.5 pl-1.5">
            <button
              aria-controls={open ? panelId : undefined}
              aria-expanded={open}
              className="flex min-h-11 w-full items-center gap-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setOpen((current) => !current)}
              type="button"
            >
              <span className="flex size-9 shrink-0 items-center justify-center text-muted-foreground">
                <ChevronDown
                  aria-hidden
                  className={cn("size-4 transition-transform", !open && "-rotate-90")}
                />
              </span>
              <span className="min-w-0 flex-1 py-1">
                <span className="block text-base font-medium leading-snug">
                  {open ? "This shop" : "Check regulars"}
                </span>
                <span className="block text-xs text-muted-foreground">{summary(regulars)}</span>
              </span>
            </button>
            {open ? (
              <div className="pb-1" id={panelId}>
                {regulars.map((item) => (
                  <RegularRow item={item} key={item.id} now={now} pantryId={pantryId} />
                ))}
                <AddRegularForm pantryId={pantryId} />
              </div>
            ) : null}
          </CardListItem>
        )}
      </CardList>
    </section>
  );
}
