import { SHOPPING_SECTIONS } from "~/lib/ingredient-sections";

/**
 * Items that left the to-buy list since the last render because someone else
 * ticked them: they were to buy, are now ticked, and weren't ticked on this phone.
 * Items that moved aisle or were removed from the menu don't count.
 */
export function remoteTicks({
  previousToBuy,
  toBuy,
  ticked,
  mine,
}: {
  /** Name → aisle, last render. */
  previousToBuy: Map<string, string>;
  toBuy: Set<string>;
  ticked: Set<string>;
  /** Names ticked on this phone that haven't left the list yet. */
  mine: Set<string>;
}): Array<{ name: string; section: string }> {
  const arrivals: Array<{ name: string; section: string }> = [];
  for (const [name, section] of previousToBuy) {
    if (toBuy.has(name) || mine.has(name) || !ticked.has(name)) continue;
    arrivals.push({ name, section });
  }
  return arrivals;
}

function sectionRank(section: string) {
  const index = SHOPPING_SECTIONS.indexOf(section as (typeof SHOPPING_SECTIONS)[number]);
  return index === -1 ? SHOPPING_SECTIONS.length : index;
}

/**
 * The to-buy sections with held rows put back in place, so the list doesn't move
 * under your finger. Items keep name order, and an aisle that only has held rows
 * still shows.
 */
export function withHeldItems<T extends { name: string }>(
  sections: Array<{ section: string; items: T[] }>,
  held: Array<{ section: string; item: T }>,
): Array<{ section: string; items: T[] }> {
  if (held.length === 0) return sections;
  const bySection = new Map(sections.map((entry) => [entry.section, [...entry.items]]));
  for (const { section, item } of held) {
    const items = bySection.get(section);
    if (items) items.push(item);
    else bySection.set(section, [item]);
  }
  return [...bySection]
    .sort(([a], [b]) => sectionRank(a) - sectionRank(b))
    .map(([section, items]) => ({
      section,
      items: items.sort((a, b) => a.name.localeCompare(b.name)),
    }));
}
