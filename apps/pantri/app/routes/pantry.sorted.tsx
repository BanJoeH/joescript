import { Check, ChevronDown, ChevronRight, CircleMinus, Plus, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { BackLink } from "~/components/back-header";
import { KeepScreenOnToggle } from "~/components/keep-screen-on-toggle";
import { Link } from "~/components/link";
import { ShoppingOfflineBanner } from "~/components/shopping/offline-banner";
import { RegularsFreshStart, setRegularStatus } from "~/components/shopping/regulars";
import { TickRow } from "~/components/shopping/tick-row";
import { Button } from "~/components/ui/button";
import { CardList, CardListItem } from "~/components/ui/card-list";
import { Menu } from "~/components/ui/menu";
import {
  celebrateAisleCleared,
  celebrateSortedComplete,
  celebrateTick,
  shouldCelebrateSortedComplete,
} from "~/lib/celebrate-sorted-complete";
import { capitalizeFirst } from "~/lib/display-case";
import {
  getIngredientSection,
  SHOPPING_SECTIONS,
  sectionColour,
  sectionColourVar,
} from "~/lib/ingredient-sections";
import {
  loadOfflineShoppingSnapshot,
  sectionsFromSnapshot,
  writeSnapshotBaseAndApply,
} from "~/lib/offline/hydrate-shopping";
import { submitShoppingMutation } from "~/lib/offline/submit-shopping-mutation";
import {
  deserializeShoppingRecipes,
  type RegularsPull,
  type ShoppingSnapshot,
  serializeShoppingRecipes,
} from "~/lib/offline/types";
import { useShoppingLocalState } from "~/lib/offline/use-shopping-local";
import { pantryPath } from "~/lib/pantry-path";
import {
  lastBoughtLabel,
  maybeRegularsToShow,
  neededRegularsNamed,
  type Regular,
} from "~/lib/regulars";
import { remoteTicks, withHeldItems } from "~/lib/remote-ticks";
import {
  type AggregatedIngredient,
  itemSources,
  sortedPillQuantity,
} from "~/lib/shopping-aggregation";
import { shouldRevalidateShoppingLoaders } from "~/lib/shopping-local-merge";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/pantry.sorted";

export { action, loader } from "./pantry.sorted.server";

export function shouldRevalidate(args: ShouldRevalidateFunctionArgs) {
  return shouldRevalidateShoppingLoaders(args);
}

function regularsOf(snapshot: ShoppingSnapshot): RegularsPull {
  return { items: snapshot.regulars, freshStartAt: snapshot.regularsFreshStartAt };
}

export async function clientLoader({ serverLoader, params }: Route.ClientLoaderArgs) {
  const pantryId = params.pantryId;
  const fromServer = serverLoader();

  // The list is already on this device (the home page keeps it in step with the server):
  // show it at once. The server's copy is saved over it when it lands, and the page, which
  // reads the on-device list, updates then (category changes made on another device, say).
  const onDevice = await loadOfflineShoppingSnapshot(pantryId).catch(() => null);
  if (onDevice) {
    fromServer
      .then((data) =>
        writeSnapshotBaseAndApply(pantryId, {
          shoppingRecipes: data.shoppingRecipes,
          oddBits: data.oddBits,
          categoryOverrides: data.categoryOverrides,
          regulars: data.regulars,
        }),
      )
      .catch(() => {});
    return {
      sections: sectionsFromSnapshot(onDevice.applied),
      pantryId,
      shoppingRecipes: deserializeShoppingRecipes(onDevice.applied.shoppingRecipes),
      oddBits: onDevice.applied.oddBits,
      categoryOverrides: onDevice.applied.categoryOverrides,
      regulars: regularsOf(onDevice.applied),
    };
  }

  try {
    const data = await fromServer;
    try {
      const applied = await writeSnapshotBaseAndApply(pantryId, {
        shoppingRecipes: data.shoppingRecipes,
        oddBits: data.oddBits,
        categoryOverrides: data.categoryOverrides,
        regulars: data.regulars,
      });
      return {
        sections: sectionsFromSnapshot(applied),
        pantryId,
        shoppingRecipes: deserializeShoppingRecipes(applied.shoppingRecipes),
        oddBits: applied.oddBits,
        categoryOverrides: applied.categoryOverrides,
        regulars: regularsOf(applied),
      };
    } catch {
      return {
        sections: sectionsFromSnapshot({
          pantryId,
          updatedAt: Date.now(),
          shoppingRecipes: serializeShoppingRecipes(data.shoppingRecipes),
          oddBits: data.oddBits,
          categoryOverrides: data.categoryOverrides,
          regulars: data.regulars.items,
          regularsFreshStartAt: data.regulars.freshStartAt,
        }),
        pantryId,
        shoppingRecipes: data.shoppingRecipes,
        oddBits: data.oddBits,
        categoryOverrides: data.categoryOverrides,
        regulars: data.regulars,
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
      regulars: regularsOf(offline.applied),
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

/** How long a row someone else ticked takes to fade and fold away. */
const ROW_FADE_MS = 320;
/** Rows someone else ticked wait until you've stopped touching the list for this long. */
const REMOTE_HOLD_MS = 2000;
/** Gap between rows when several leave together. */
const REMOTE_STAGGER_MS = 140;
/**
 * Your own ticks stay yours this long, even after they leave the list: while the
 * phone syncs, a tick can briefly come back and leave again, and mustn't then be
 * taken for someone else's.
 */
const MINE_FOR_MS = 30_000;

type HeldRow = { section: string; leaving: { delay: number } | null };

function SortedItemRow({
  action,
  pantryId,
  item,
  section,
  clearsAisle = false,
  onLocalToggle,
  leaving,
  onGone,
  regulars = [],
}: {
  action: string;
  pantryId: string;
  item: AggregatedIngredient;
  section: string;
  /** Every regular: a row with a needed one gets "Not needed" next to its tick. */
  regulars?: Regular[];
  /** Ticking this empties its aisle while other aisles still have items. */
  clearsAisle?: boolean;
  /** Called before this phone saves a tick, so it isn't mistaken for someone else's. */
  onLocalToggle?: (canonicalName: string, next: boolean) => void;
  /** Someone else ticked this: puff and fade out after `delay` ms, then call `onGone`. */
  leaving?: { delay: number };
  onGone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [fading, setFading] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const onGoneRef = useRef(onGone);
  onGoneRef.current = onGone;
  const leavingDelay = leaving?.delay;

  useEffect(() => {
    if (leavingDelay == null) return;
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = window.setTimeout(() => {
      const rect = rowRef.current?.getBoundingClientRect();
      if (rect) void celebrateTick({ x: rect.left + 24, y: rect.top + rect.height / 2 });
      setFading(true);
    }, leavingDelay);
    const gone = window.setTimeout(
      () => onGoneRef.current?.(),
      leavingDelay + (reduced ? 0 : ROW_FADE_MS),
    );
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(gone);
    };
  }, [leavingDelay]);
  const name = capitalizeFirst(item.name);
  const neededRegulars = item.purchased ? [] : neededRegularsNamed(regulars, item.name);
  const panelId = `sorted-item-${item.canonicalName.replace(/\s+/g, "-")}-sources`;
  const sources = open ? itemSources(item) : [];

  function toggle(next: boolean) {
    onLocalToggle?.(item.canonicalName, next);
    const row = rowRef.current;
    if (next && clearsAisle && row) {
      const rect = row.getBoundingClientRect();
      const colour = getComputedStyle(row).getPropertyValue(sectionColourVar(section)).trim();
      void celebrateAisleCleared(colour || "#f2b544", {
        x: rect.left + 30,
        y: rect.top + rect.height / 2,
      });
    }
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
    <CardListItem
      className={cn(
        "grid grid-rows-[1fr] motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-300",
        fading && "grid-rows-[0fr] border-transparent opacity-0",
      )}
    >
      <div className={cn("min-h-0", fading && "overflow-hidden")}>
        <div className="flex items-center py-1 pr-1.5 pl-1.5" ref={rowRef}>
          <TickRow
            checked={item.purchased}
            name={name}
            onToggle={toggle}
            quantity={sortedPillQuantity(item)}
          />
          {neededRegulars.length > 0 ? (
            <button
              aria-label={`${name} not needed this shop`}
              className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                for (const regular of neededRegulars) {
                  setRegularStatus(pantryId, regular, "skipped");
                }
              }}
              title="Not needed this shop"
              type="button"
            >
              <CircleMinus aria-hidden className="size-4.5" />
            </button>
          ) : null}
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
                    {source.oddBits
                      ? "From odd bits"
                      : source.regular
                        ? "A regular"
                        : `For ${capitalizeFirst(source.source)}`}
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
      </div>
    </CardListItem>
  );
}

/** A now-and-then regular not on the list this shop: a reminder as you pass its aisle. */
function MaybeRegularRow({ item, pantryId }: { item: Regular; pantryId: string }) {
  const name = capitalizeFirst(item.name);
  return (
    <CardListItem>
      <div className="flex items-center gap-1 py-1 pr-1.5 pl-1.5">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center">
          <span className="size-6 rounded-full border-2 border-dashed border-muted-foreground/40" />
        </span>
        <span className="min-w-0 flex-1 py-1 text-muted-foreground">
          <span className="block text-base leading-snug">{name}</span>
          <span className="block text-xs">
            Maybe · {lastBoughtLabel(item.lastBoughtAt, Date.now())}
          </span>
        </span>
        <Button
          aria-label={`Add ${name} to this shop`}
          className="size-10 shrink-0 text-primary"
          onClick={() => setRegularStatus(pantryId, item, "needed")}
          size="icon"
          type="button"
          variant="ghost"
        >
          <Plus className="size-5" />
        </Button>
        <Button
          aria-label={`${name} not needed this shop`}
          className="size-10 shrink-0 text-muted-foreground"
          onClick={() => setRegularStatus(pantryId, item, "skipped")}
          size="icon"
          type="button"
          variant="ghost"
        >
          <X className="size-4" />
        </Button>
      </div>
    </CardListItem>
  );
}

export default function SortedPage({ loaderData }: Route.ComponentProps) {
  const { pantryId, shoppingRecipes, oddBits, categoryOverrides, regulars } = loaderData;
  const action = pantryPath(pantryId, "shopping/sorted");
  const local = useShoppingLocalState(pantryId, {
    recipes: shoppingRecipes,
    oddBits,
    categoryOverrides,
    regulars,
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
        regulars: local.regulars,
        // Not read when grouping aisles.
        regularsFreshStartAt: null,
      }),
    [pantryId, local.recipes, local.oddBits, local.categoryOverrides, local.regulars],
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

  // Someone else's ticks: hold their rows in place (ticked) while you're touching the
  // list, then puff and fade them out, so the list never moves under your finger.
  const mineRef = useRef(new Map<string, number>());
  const lastTouchRef = useRef(0);
  const previousToBuyRef = useRef<Map<string, string> | null>(null);
  const [held, setHeld] = useState<Map<string, HeldRow>>(() => new Map());

  useEffect(() => {
    const current = new Map(
      toBuySections.flatMap(({ section, items }) =>
        items.map((item) => [item.canonicalName, section] as const),
      ),
    );
    const tickedNames = new Set(ticked.map((item) => item.canonicalName));
    const previous = previousToBuyRef.current;
    previousToBuyRef.current = current;
    const now = Date.now();
    for (const [name, at] of mineRef.current) {
      if (now - at > MINE_FOR_MS) mineRef.current.delete(name);
    }
    const arrivals = previous
      ? remoteTicks({
          previousToBuy: previous,
          toBuy: new Set(current.keys()),
          ticked: tickedNames,
          mine: new Set(mineRef.current.keys()),
        })
      : [];
    setHeld((existing) => {
      let changed = false;
      const next = new Map(existing);
      for (const name of next.keys()) {
        // Unticked again, or gone from the menu: stop holding it.
        if (!tickedNames.has(name)) {
          next.delete(name);
          changed = true;
        }
      }
      for (const { name, section } of arrivals) {
        next.set(name, { section, leaving: null });
        changed = true;
      }
      return changed ? next : existing;
    });
  }, [toBuySections, ticked]);

  useEffect(() => {
    const waiting = [...held.values()].some((row) => row.leaving == null);
    if (!waiting) return;
    const timer = window.setTimeout(
      () => {
        if (Date.now() - lastTouchRef.current < REMOTE_HOLD_MS) {
          // Touched again meanwhile: look again later.
          setHeld((existing) => new Map(existing));
          return;
        }
        setHeld((existing) => {
          const next = new Map(existing);
          let index = 0;
          for (const [name, row] of next) {
            if (row.leaving == null) {
              next.set(name, { ...row, leaving: { delay: index * REMOTE_STAGGER_MS } });
              index += 1;
            }
          }
          return next;
        });
      },
      Math.max(0, lastTouchRef.current + REMOTE_HOLD_MS - Date.now()) + 50,
    );
    return () => window.clearTimeout(timer);
  }, [held]);

  const tickedByName = useMemo(
    () => new Map(ticked.map((item) => [item.canonicalName, item])),
    [ticked],
  );
  const displaySections = useMemo(
    () =>
      withHeldItems(
        toBuySections,
        [...held].flatMap(([name, row]) => {
          const item = tickedByName.get(name);
          return item ? [{ section: row.section, item }] : [];
        }),
      ),
    [toBuySections, held, tickedByName],
  );
  const tickedShown = ticked.filter((item) => !held.has(item.canonicalName));

  // Now-and-then regulars not added this shop sit faded at the end of their aisle.
  const shownSections = useMemo(() => {
    const onTheList = new Set(
      viewSections.flatMap(({ items }) => items.map((item) => item.canonicalName)),
    );
    const maybes = new Map<string, Regular[]>();
    for (const item of maybeRegularsToShow(local.regulars, onTheList)) {
      const section = getIngredientSection(item.name, local.categoryOverrides);
      maybes.set(section, [...(maybes.get(section) ?? []), item]);
    }
    const items = new Map<string, AggregatedIngredient[]>(
      displaySections.map(({ section, items }) => [section, items]),
    );
    return SHOPPING_SECTIONS.filter((section) => items.has(section) || maybes.has(section)).map(
      (section) => ({
        section,
        items: items.get(section) ?? [],
        maybes: maybes.get(section) ?? [],
      }),
    );
  }, [viewSections, displaySections, local.regulars, local.categoryOverrides]);

  function noteLocalToggle(canonicalName: string, next: boolean) {
    if (next) mineRef.current.set(canonicalName, Date.now());
    else mineRef.current.delete(canonicalName);
    lastTouchRef.current = Date.now();
  }

  function forget(canonicalName: string) {
    setHeld((existing) => {
      if (!existing.has(canonicalName)) return existing;
      const next = new Map(existing);
      next.delete(canonicalName);
      return next;
    });
  }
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

  // The progress bar sticks to the top; aisle headings stick just below it.
  const hasItems = total > 0;
  const progressRef = useRef<HTMLDivElement>(null);
  const [progressHeight, setProgressHeight] = useState(0);
  useEffect(() => {
    const element = hasItems ? progressRef.current : null;
    if (!element) {
      setProgressHeight(0);
      return;
    }
    const measure = () => setProgressHeight(element.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasItems]);

  return (
    <div
      className="flex flex-col gap-3 pb-4"
      style={{ "--sorted-sticky-top": `${progressHeight}px` } as React.CSSProperties}
      onPointerDown={() => {
        lastTouchRef.current = Date.now();
      }}
    >
      <ShoppingOfflineBanner pantryId={pantryId} />
      <header className="flex flex-col gap-3 pt-1">
        <BackLink label="Menu" to={pantryPath(pantryId, "shopping")} />
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold uppercase tracking-[0.08em]">In the shop</h1>
          <KeepScreenOnToggle />
        </div>
        <RegularsFreshStart
          freshStartAt={local.regularsFreshStartAt}
          pantryId={pantryId}
          regulars={local.regulars}
        />
      </header>
      {hasItems ? (
        <div
          className="sticky top-0 z-20 -mx-1 -mt-1 flex flex-col gap-2 bg-background px-1 pt-1 pb-2"
          ref={progressRef}
        >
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

      {total > 0 && remainingCount === 0 && held.size === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check aria-hidden className="size-6" strokeWidth={3} />
          </span>
          <p className="text-lg font-bold">Got everything</p>
        </div>
      ) : null}

      {shownSections.map(({ section, items, maybes }) => (
        <section aria-label={section} key={section}>
          <h2 className="sticky top-(--sorted-sticky-top) z-10 -mx-1 flex items-center gap-2 bg-background px-1 pt-2 pb-1.5 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
            <SectionSwatch section={section} />
            {section}
          </h2>
          <CardList className="overflow-visible rounded-xl">
            {items.map((item) => {
              const heldRow = held.get(item.canonicalName);
              return (
                <SortedItemRow
                  action={action}
                  // The whole-list confetti covers the very last item.
                  clearsAisle={
                    !heldRow &&
                    items.filter((other) => !held.has(other.canonicalName)).length === 1 &&
                    remainingCount > 1
                  }
                  item={item}
                  key={item.canonicalName}
                  leaving={heldRow?.leaving ?? undefined}
                  onGone={() => forget(item.canonicalName)}
                  onLocalToggle={noteLocalToggle}
                  pantryId={pantryId}
                  regulars={local.regulars}
                  section={section}
                />
              );
            })}
            {maybes.map((regular) => (
              <MaybeRegularRow item={regular} key={regular.id} pantryId={pantryId} />
            ))}
          </CardList>
        </section>
      ))}

      {tickedShown.length > 0 ? (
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
              Ticked off ({tickedShown.length})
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
              {tickedShown.map((item) => (
                <SortedItemRow
                  action={action}
                  item={item}
                  onLocalToggle={noteLocalToggle}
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
