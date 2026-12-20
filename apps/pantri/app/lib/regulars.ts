import { getCanonicalIngredientName } from "~/lib/ingredient-name";
import { REGULARS_SOURCE, type ShoppingLine } from "~/lib/shopping-aggregation";

/**
 * Regulars: things bought most shops outside any recipe. See docs/regulars.md.
 * Shared by the server, the on-device snapshot and the pages, so it stays plain data.
 */

export const REGULAR_FREQUENCIES = ["every", "sometimes"] as const;
export type RegularFrequency = (typeof REGULAR_FREQUENCIES)[number];

/**
 * needed: on the list, to buy. bought: ticked off. maybe: on the Sometimes shelf, not on
 * this shop's list. skipped: no longer set (an early version used it); shown as on the shelf.
 */
export const REGULAR_STATUSES = ["needed", "maybe", "skipped", "bought"] as const;
export type RegularStatus = (typeof REGULAR_STATUSES)[number];

export type Regular = {
  id: string;
  name: string;
  frequency: RegularFrequency;
  status: RegularStatus;
  /** Milliseconds since the epoch, or null if never ticked as bought. */
  lastBoughtAt: number | null;
};

export { REGULARS_SOURCE };

/** The Menu route's Regulars intents, which the outbox queues like the rest of the list. */
export const REGULARS_INTENTS = [
  "add-regular",
  "remove-regular",
  "set-regular-status",
  "set-regular-frequency",
  "regulars-fresh-start",
  "restore-regulars",
  "copy-regulars-from-recipe",
] as const;

export function isRegularsIntent(intent: string): boolean {
  return REGULARS_INTENTS.includes(intent as (typeof REGULARS_INTENTS)[number]);
}

export function isRegularFrequency(value: unknown): value is RegularFrequency {
  return REGULAR_FREQUENCIES.includes(value as RegularFrequency);
}

export function isRegularStatus(value: unknown): value is RegularStatus {
  return REGULAR_STATUSES.includes(value as RegularStatus);
}

/** How an item starts a shop: regulars on the list, Sometimes items on the shelf ("maybe"). */
export function freshStatus(frequency: RegularFrequency): RegularStatus {
  return frequency === "every" ? "needed" : "maybe";
}

/** Set one item's state. Becoming bought records when, for "bought 5 weeks ago". */
export function withStatus(item: Regular, status: RegularStatus, now: number): Regular {
  if (item.status === status) return item;
  return {
    ...item,
    status,
    lastBoughtAt: status === "bought" ? now : item.lastBoughtAt,
  };
}

/** Moving between Regulars and Sometimes. Ticked off stays ticked off; otherwise it takes
 * the new list's starting place (on the list, or on the Sometimes shelf). */
export function withFrequency(item: Regular, frequency: RegularFrequency): Regular {
  if (item.frequency === frequency) return item;
  return {
    ...item,
    frequency,
    status: item.status === "bought" ? "bought" : freshStatus(frequency),
  };
}

/** Untick all: every item back to how it starts a shop. When each was last bought is kept. */
export function freshStart(items: Regular[]): Regular[] {
  return items.map((item) => {
    const status = freshStatus(item.frequency);
    return item.status === status ? item : { ...item, status };
  });
}

/** On the list for this shop: to buy, or ticked off. */
export function isOnTheList(item: Regular): boolean {
  return item.status === "needed" || item.status === "bought";
}

/** The regulars to buy this shop, as lines the in-shop page aggregates with the rest. */
export function regularShoppingLines(items: Regular[]): ShoppingLine[] {
  return items.filter(isOnTheList).map((item) => ({
    name: item.name,
    amount: null,
    unit: null,
    purchased: item.status === "bought",
    source: REGULARS_SOURCE,
  }));
}

/**
 * The in-shop tick (by name) reaching regulars: ticking marks a needed regular bought,
 * unticking puts a bought one back to needed. Maybe and skipped items aren't on the list,
 * so a recipe's tick of the same name leaves them alone.
 */
export function setRegularsPurchasedByName(
  items: Regular[],
  name: string,
  purchased: boolean,
  now: number,
): Regular[] {
  const canonical = getCanonicalIngredientName(name);
  return items.map((item) => {
    if (getCanonicalIngredientName(item.name) !== canonical) return item;
    if (purchased && item.status === "needed") return withStatus(item, "bought", now);
    if (!purchased && item.status === "bought") return withStatus(item, "needed", now);
    return item;
  });
}

/** Names from a recipe's ingredients that aren't regulars yet, once each. */
export function newRegularNames(names: string[], existing: Pick<Regular, "name">[]): string[] {
  const seen = new Set(existing.map((item) => getCanonicalIngredientName(item.name)));
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const canonical = getCanonicalIngredientName(name);
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(name);
  }
  return out;
}

/** Midnight at the start of `now`'s day, in this device's time zone. */
function startOfDay(now: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "bought today", "bought 3 days ago", "bought 5 weeks ago", "never bought". */
export function lastBoughtLabel(lastBoughtAt: number | null, now: number): string {
  if (lastBoughtAt == null) return "never bought";
  const days = Math.round((startOfDay(now) - startOfDay(lastBoughtAt)) / DAY_MS);
  if (days <= 0) return "bought today";
  if (days === 1) return "bought yesterday";
  if (days < 14) return `bought ${days} days ago`;
  if (days < 61) return `bought ${Math.round(days / 7)} weeks ago`;
  return `bought ${Math.round(days / 30)} months ago`;
}
