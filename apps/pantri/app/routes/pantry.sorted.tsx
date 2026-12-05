import { Check, ChevronDown, ChevronLeft, ChevronRight, RotateCcw, Sun } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { Link } from "~/components/link";
import { ShoppingOfflineBanner } from "~/components/shopping/offline-banner";
import { TickRow } from "~/components/shopping/tick-row";
import { CardList, CardListItem } from "~/components/ui/card-list";
import { Menu } from "~/components/ui/menu";
import {
  celebrateSortedComplete,
  shouldCelebrateSortedComplete,
} from "~/lib/celebrate-sorted-complete";
import { capitalizeFirst } from "~/lib/display-case";
import { getIngredientSection, SHOPPING_SECTIONS, sectionColour } from "~/lib/ingredient-sections";
import {
  loadOfflineShoppingSnapshot,
  sectionsFromSnapshot,
  writeSnapshotBaseAndApply,
} from "~/lib/offline/hydrate-shopping";
import { submitShoppingMutation } from "~/lib/offline/submit-shopping-mutation";
import { deserializeShoppingRecipes, serializeShoppingRecipes } from "~/lib/offline/types";
import { useShoppingLocalState } from "~/lib/offline/use-shopping-local";
import { pantryPath } from "~/lib/pantry-path";
import {
  type AggregatedIngredient,
  itemSources,
  sortedPillQuantity,
} from "~/lib/shopping-aggregation";
import { shouldRevalidateShoppingLoaders } from "~/lib/shopping-local-merge";
import { useWakeLock } from "~/lib/use-wake-lock";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/pantry.sorted";

export { action, loader } from "./pantry.sorted.server";

export function shouldRevalidate(args: ShouldRevalidateFunctionArgs) {
  return shouldRevalidateShoppingLoaders(args);
}

export async function clientLoader({ serverLoader, params }: Route.ClientLoaderArgs) {
  const pantryId = params.pantryId;
  try {
    const data = await serverLoader();
    try {
      const applied = await writeSnapshotBaseAndApply(pantryId, {
        shoppingRecipes: data.shoppingRecipes,
        oddBits: data.oddBits,
        categoryOverrides: data.categoryOverrides,
      });
      return {
        sections: sectionsFromSnapshot(applied),
        pantryId,
        shoppingRecipes: deserializeShoppingRecipes(applied.shoppingRecipes),
        oddBits: applied.oddBits,
        categoryOverrides: applied.categoryOverrides,
      };
    } catch {
      return {
        sections: sectionsFromSnapshot({
          pantryId,
          updatedAt: Date.now(),
          shoppingRecipes: serializeShoppingRecipes(data.shoppingRecipes),
          oddBits: data.oddBits,
          categoryOverrides: data.categoryOverrides,
        }),
        pantryId,
        shoppingRecipes: data.shoppingRecipes,
        oddBits: data.oddBits,
        categoryOverrides: data.categoryOverrides,
      };
    }
  } catch (error) {
    const offline = await loadOfflineShoppingSnapshot(pantryId);
    if (!offline) throw error;
    return {
      sections: sectionsFromSnapshot(offline.applied),
      pantryId,
      shoppingRecipes: deserializeShoppingRecipes(offline.applied.shoppingRecipes),
      oddBits: offline.applied.oddBits,
      categoryOverrides: offline.applied.categoryOverrides,
    };
  }
}
clientLoader.hydrate = true;

export function meta(_args: Route.MetaArgs) {
  return [{ title: "In the shop · Pantri" }];
}

function SectionSwatch({ section, className }: { section: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("size-2.5 shrink-0 rounded-[3px]", className)}
      style={{ backgroundColor: sectionColour(section) }}
    />
  );
}

function SortedItemRow({
  action,
  pantryId,
  item,
  section,
}: {
  action: string;
  pantryId: string;
  item: AggregatedIngredient;
  section: string;
}) {
  const [open, setOpen] = useState(false);
  const name = capitalizeFirst(item.name);
  const panelId = `sorted-item-${item.canonicalName.replace(/\s+/g, "-")}-sources`;
  const sources = open ? itemSources(item) : [];

  function toggle(next: boolean) {
    void submitShoppingMutation({
      pantryId,
      action,
      fields: { intent: "toggle", name: item.name, purchased: String(next) },
    });
  }

  function moveToSection(nextSection: string) {
    if (nextSection === section) return;
    void submitShoppingMutation({
      pantryId,
      action,
      fields: { intent: "set-category", name: item.name, section: nextSection },
    });
  }

  return (
    <CardListItem>
      <div className="flex items-center py-1 pr-1.5 pl-1.5">
        <TickRow
          checked={item.purchased}
          name={name}
          onToggle={toggle}
          quantity={sortedPillQuantity(item)}
        />
        <button
          aria-controls={open ? panelId : undefined}
          aria-expanded={open}
          aria-label={`Where ${item.name} is from`}
          className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setOpen((current) => !current)}
          type="button"
        >
          <ChevronDown
            aria-hidden
            className={cn("size-4.5 transition-transform", open && "rotate-180")}
          />
        </button>
      </div>
      {open ? (
        <div className="flex flex-col gap-1 pr-4 pb-2.5 pl-[2.875rem]" id={panelId}>
          <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
            {sources.map((source) => (
              <li
                className={cn("flex items-baseline gap-3", source.purchased && "line-through")}
                key={source.source}
              >
                <span className="min-w-0 flex-1">
                  {source.oddBits ? "From odd bits" : `For ${capitalizeFirst(source.source)}`}
                  {source.copies > 1 ? ` ×${source.copies}` : ""}
                </span>
                {source.quantity ? (
                  <span className="shrink-0 text-xs tabular-nums">{source.quantity}</span>
                ) : null}
              </li>
            ))}
          </ul>
          <Menu
            items={SHOPPING_SECTIONS.map((option) => ({
              label: option,
              icon:
                option === section ? (
                  <Check aria-hidden />
                ) : (
                  <SectionSwatch className="mx-[3px]" section={option} />
                ),
              onSelect: () => moveToSection(option),
            }))}
            label={`Move ${item.name} to another aisle`}
            trigger={
              <>
                <SectionSwatch section={section} />
                {section} · Move
                <ChevronDown aria-hidden className="size-3.5" />
              </>
            }
            triggerClassName="-ml-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      ) : null}
    </CardListItem>
  );
}

function KeepScreenOnToggle() {
  const wakeLock = useWakeLock();
  if (!wakeLock.supported) return null;
  return (
    <button
      aria-label="Keep screen on"
      aria-pressed={wakeLock.enabled}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        wakeLock.enabled
          ? "border-primary bg-primary text-primary-foreground"
          : "border-input text-foreground hover:bg-accent",
      )}
      onClick={() => wakeLock.setEnabled(!wakeLock.enabled)}
      title={wakeLock.enabled ? "Screen stays on" : "Keep screen on"}
      type="button"
    >
      <Sun aria-hidden className="size-5" />
    </button>
  );
}

export default function SortedPage({ loaderData }: Route.ComponentProps) {
  const { pantryId, shoppingRecipes, oddBits, categoryOverrides } = loaderData;
  const action = pantryPath(pantryId, "shopping/sorted");
  const local = useShoppingLocalState(pantryId, {
    recipes: shoppingRecipes,
    oddBits,
    categoryOverrides,
  });
  const [tickedOpen, setTickedOpen] = useState(false);

  const viewSections = useMemo(
    () =>
      sectionsFromSnapshot({
        pantryId,
        updatedAt: 0,
        shoppingRecipes: serializeShoppingRecipes(local.recipes),
        oddBits: local.oddBits,
        categoryOverrides: local.categoryOverrides,
      }),
    [pantryId, local.recipes, local.oddBits, local.categoryOverrides],
  );

  const { toBuySections, ticked } = useMemo(() => {
    const purchased: Array<AggregatedIngredient & { section: string }> = [];
    const toBuy = viewSections
      .map((section) => {
        const items = section.items.filter((item) => {
          if (item.purchased) {
            purchased.push({ ...item, section: section.section });
            return false;
          }
          return true;
        });
        return { ...section, items };
      })
      .filter((section) => section.items.length > 0);

    purchased.sort((a, b) => a.name.localeCompare(b.name));
    return { toBuySections: toBuy, ticked: purchased };
  }, [viewSections]);

  const remainingCount = useMemo(
    () => toBuySections.reduce((count, section) => count + section.items.length, 0),
    [toBuySections],
  );
  const total = remainingCount + ticked.length;

  const prevRemainingRef = useRef<number | null>(null);
  const celebrationReadyRef = useRef(false);

  useEffect(() => {
    if (
      shouldCelebrateSortedComplete(
        prevRemainingRef.current,
        remainingCount,
        celebrationReadyRef.current,
      )
    ) {
      void celebrateSortedComplete();
    }
    prevRemainingRef.current = remainingCount;
    celebrationReadyRef.current = true;
  }, [remainingCount]);

  const tickedPanelId = "sorted-ticked-off";

  return (
    <div className="flex flex-col gap-3 pb-4">
      <ShoppingOfflineBanner pantryId={pantryId} />
      <header className="flex flex-col gap-3 pt-1">
        <Link
          className="-ml-1 inline-flex w-fit items-center gap-0.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          to={pantryPath(pantryId, "shopping")}
        >
          <ChevronLeft aria-hidden className="size-4" />
          Menu
        </Link>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold uppercase tracking-[0.08em]">In the shop</h1>
          <KeepScreenOnToggle />
        </div>
        {total > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-foreground/85" id="sorted-progress">
              {ticked.length} of {total} ticked
            </p>
            <div
              aria-labelledby="sorted-progress"
              aria-valuemax={total}
              aria-valuemin={0}
              aria-valuenow={ticked.length}
              className="h-1.5 overflow-hidden rounded-full bg-secondary"
              role="progressbar"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${Math.round((ticked.length / total) * 100)}%` }}
              />
            </div>
          </div>
        ) : null}
      </header>

      {total === 0 ? (
        <CardList className="rounded-xl">
          <CardListItem className="flex flex-col items-start gap-2 px-4 py-4 text-sm text-muted-foreground">
            Nothing to shop for yet.
            <Link
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
              to={pantryPath(pantryId, "shopping")}
            >
              Plan the menu
            </Link>
          </CardListItem>
        </CardList>
      ) : null}

      {total > 0 && remainingCount === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check aria-hidden className="size-6" strokeWidth={3} />
          </span>
          <p className="text-lg font-bold">Got everything</p>
        </div>
      ) : null}

      {toBuySections.map(({ section, items }) => (
        <section aria-label={section} key={section}>
          <h2 className="sticky top-0 z-10 -mx-1 flex items-center gap-2 bg-background px-1 pt-2 pb-1.5 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <SectionSwatch section={section} />
            {section}
          </h2>
          <CardList className="overflow-visible rounded-xl">
            {items.map((item) => (
              <SortedItemRow
                action={action}
                item={item}
                key={item.canonicalName}
                pantryId={pantryId}
                section={section}
              />
            ))}
          </CardList>
        </section>
      ))}

      {ticked.length > 0 ? (
        <section className="mt-2" aria-label="Ticked off">
          <div className="flex items-center gap-1">
            <button
              aria-controls={tickedOpen ? tickedPanelId : undefined}
              aria-expanded={tickedOpen}
              className="-ml-1 flex min-h-11 flex-1 items-center gap-2 rounded-lg px-1 text-left text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setTickedOpen((current) => !current)}
              type="button"
            >
              <ChevronRight
                aria-hidden
                className={cn("size-4 transition-transform", tickedOpen && "rotate-90")}
              />
              Ticked off ({ticked.length})
            </button>
            <button
              aria-label={`Untick all ${ticked.length}`}
              className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                void submitShoppingMutation({
                  pantryId,
                  action,
                  fields: { intent: "clear-all-purchased" },
                });
              }}
              title="Untick all"
              type="button"
            >
              <RotateCcw aria-hidden className="size-4" />
            </button>
          </div>
          {tickedOpen ? (
            <CardList className="overflow-visible rounded-xl bg-card/60" id={tickedPanelId}>
              {ticked.map((item) => (
                <SortedItemRow
                  action={action}
                  item={item}
                  key={item.canonicalName}
                  pantryId={pantryId}
                  section={item.section || getIngredientSection(item.name)}
                />
              ))}
            </CardList>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
