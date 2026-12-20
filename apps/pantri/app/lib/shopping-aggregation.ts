import { getCanonicalIngredientName } from "./ingredient-name";
import {
  convertWithinDimension,
  formatAmountWithUnit,
  formatPillQuantity,
  getUnitDimension,
  normalizeAggregatedAmount,
  normalizeUnit,
  preferredDisplayUnit,
  type UnitDimension,
} from "./units";

export type ShoppingLine = {
  name: string;
  amount: number | null;
  unit: string | null;
  purchased: boolean;
  source: string;
};

export type AggregatedAmount = {
  amount: number;
  /** `null` means a plain count ("each"). */
  unit: string | null;
};

/** One shopping-list line rolled into an aggregated row. */
export type AggregatedInstance = {
  key: string;
  source: string;
  amount: number | null;
  unit: string | null;
  purchased: boolean;
  /** Human-readable quantity for this line, e.g. "2 cloves", "500g", or "—". */
  quantityText: string;
};

/**
 * One row in the sorted-shopping view: every instance of an ingredient name
 * across recipes and odd bits, aggregated into as few quantity lines as
 * possible. Amounts that share a unit dimension (e.g. g/kg) are summed into a
 * single converted total; incompatible dimensions (e.g. g and each) become
 * separate entries in `amounts`, and `quantityLabel` renders the split
 * (e.g. "500g + 3\u00d7").
 */
export type AggregatedIngredient = {
  canonicalName: string;
  name: string;
  sources: string[];
  /** True only when every underlying instance has been marked purchased. */
  purchased: boolean;
  purchasedCount: number;
  instanceCount: number;
  instances: AggregatedInstance[];
  amounts: AggregatedAmount[];
  quantityLabel: string;
};

const DIMENSION_ORDER: UnitDimension[] = ["mass", "volume", "count"];

function formatInstanceQuantity(line: Pick<ShoppingLine, "amount" | "unit">): string {
  if (line.amount === null) {
    return "—";
  }

  return formatAmountWithUnit(line.amount, line.unit);
}

/** The source name odd bits carry on the shopping list. */
export const ODD_BITS_SOURCE = "Odd Bits";

/** The source name regulars carry on the shopping list (see ~/lib/regulars). */
export const REGULARS_SOURCE = "Regulars";

/**
 * The quantity pill for some lines of one ingredient: the measured amounts summed
 * (e.g. "1kg", "5 cloves", "×4"), or, when none has an amount (recipes from before
 * quantities existed), how many lines there are ("×2"). Null for one bare line.
 */
function pillQuantityFor(instances: AggregatedInstance[]): string | null {
  const measured = instances.filter((instance) => instance.amount !== null);
  if (measured.length === 0) return instances.length > 1 ? `\u00d7${instances.length}` : null;
  return measuredQuantity(measured);
}

function measuredQuantity(instances: AggregatedInstance[]): string | null {
  const measured = instances.filter((instance) => instance.amount !== null);
  if (measured.length === 0) return null;
  const [total] = aggregateIngredients(
    measured.map((instance) => ({
      name: "item",
      amount: instance.amount,
      unit: instance.unit,
      purchased: false,
      source: "",
    })),
  );
  return total.amounts.map(({ amount, unit }) => formatPillQuantity(amount, unit)).join(" + ");
}

/**
 * The pill on an in-the-shop row: what is still to buy, or, once every line is
 * ticked, the whole amount.
 */
export function sortedPillQuantity(item: AggregatedIngredient): string | null {
  const open = item.purchased
    ? item.instances
    : item.instances.filter((instance) => !instance.purchased);
  return pillQuantityFor(open);
}

export type ItemSource = {
  /** The recipe name, ODD_BITS_SOURCE or REGULARS_SOURCE. */
  source: string;
  oddBits: boolean;
  regular: boolean;
  /** Lines from this source: copies of the recipe on the menu, or repeated odd bits. */
  copies: number;
  /** Measured amount this source needs, if any line has one. */
  quantity: string | null;
  purchased: boolean;
};

/** Where an in-the-shop row came from, one entry per recipe (copies merged) or odd bits. */
export function itemSources(item: AggregatedIngredient): ItemSource[] {
  const groups = new Map<string, AggregatedInstance[]>();
  for (const instance of item.instances) {
    const group = groups.get(instance.source);
    if (group) group.push(instance);
    else groups.set(instance.source, [instance]);
  }
  return [...groups].map(([source, instances]) => ({
    source,
    oddBits: source === ODD_BITS_SOURCE,
    regular: source === REGULARS_SOURCE,
    copies: instances.length,
    quantity: measuredQuantity(instances),
    purchased: instances.every((instance) => instance.purchased),
  }));
}

function formatQuantityLabel(amounts: AggregatedAmount[]): string {
  if (amounts.length === 0) return "";
  return amounts.map(({ amount, unit }) => formatAmountWithUnit(amount, unit)).join(" + ");
}

function sharedCountDisplayUnit(lines: ShoppingLine[]): string | null {
  const numericLines = lines.filter(
    (line): line is ShoppingLine & { amount: number } => line.amount !== null,
  );
  if (numericLines.length === 0) {
    return null;
  }

  const normalized = numericLines.map((line) => normalizeUnit(line.unit));
  const unique = new Set(normalized.map((unit) => unit ?? "__none__"));
  if (unique.size !== 1) {
    return null;
  }

  const unit = normalized[0];
  if (!unit || unit === "each") {
    return null;
  }

  return unit;
}

function aggregateDimensionBucket(
  dimension: UnitDimension,
  lines: ShoppingLine[],
): AggregatedAmount[] {
  const numericLines = lines.filter(
    (line): line is ShoppingLine & { amount: number } => line.amount !== null,
  );
  const unspecifiedCount = lines.length - numericLines.length;
  const result: AggregatedAmount[] = [];

  if (numericLines.length > 0) {
    const displayUnit =
      dimension === "count"
        ? sharedCountDisplayUnit(lines)
        : preferredDisplayUnit(
            dimension,
            numericLines.map((line) => line.unit),
          );
    const total = numericLines.reduce((sum, line) => {
      const converted = convertWithinDimension(line.amount, line.unit, displayUnit);
      return sum + (converted ?? line.amount);
    }, 0);
    result.push(normalizeAggregatedAmount(total, displayUnit, dimension));
  }

  if (unspecifiedCount > 0) {
    result.push({ amount: unspecifiedCount, unit: null });
  }

  return result;
}

/**
 * Aggregate every ingredient instance across shopping recipes and odd bits
 * into one row per canonical name, summing compatible-unit amounts and
 * tracking which sources (recipe names, "Odd Bits") contributed each line.
 * A row is `purchased` only once every underlying instance is.
 */
export function aggregateIngredients(lines: ShoppingLine[]): AggregatedIngredient[] {
  const groups = new Map<string, ShoppingLine[]>();
  const order: string[] = [];

  for (const line of lines) {
    const key = getCanonicalIngredientName(line.name);
    const existing = groups.get(key);
    if (existing) {
      existing.push(line);
    } else {
      groups.set(key, [line]);
      order.push(key);
    }
  }

  const result = order.map((canonicalName) => {
    const groupLines = groups.get(canonicalName) as ShoppingLine[];

    const buckets = new Map<UnitDimension, ShoppingLine[]>();
    for (const line of groupLines) {
      const dimension = getUnitDimension(line.unit);
      const bucket = buckets.get(dimension);
      if (bucket) {
        bucket.push(line);
      } else {
        buckets.set(dimension, [line]);
      }
    }

    const amounts = DIMENSION_ORDER.flatMap((dimension) => {
      const bucketLines = buckets.get(dimension);
      return bucketLines ? aggregateDimensionBucket(dimension, bucketLines) : [];
    });

    const instances = groupLines.map((line, index) => ({
      key: `${line.source}:${line.amount ?? "null"}:${line.unit ?? "null"}:${line.purchased}:${index}`,
      source: line.source,
      amount: line.amount,
      unit: line.unit,
      purchased: line.purchased,
      quantityText: formatInstanceQuantity(line),
    }));

    return {
      canonicalName,
      name: groupLines[0].name.toLowerCase().trim(),
      sources: groupLines.map((line) => line.source),
      purchased: groupLines.every((line) => line.purchased),
      purchasedCount: groupLines.filter((line) => line.purchased).length,
      instanceCount: groupLines.length,
      instances,
      amounts,
      quantityLabel: formatQuantityLabel(amounts),
    } satisfies AggregatedIngredient;
  });

  return result.sort((a, b) => a.name.localeCompare(b.name));
}
