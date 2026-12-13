import type { RecipeIngredient } from "~/lib/recipe-schema";

const PREP_WORDS =
  "diced|minced|chopped|sliced|crushed|grated|shredded|drained|divided|peeled|seeded|softened|melted|room temperature|picked|rinsed|juiced";

const TRAILING_PREP_PATTERNS: RegExp[] = [
  /^(.*?)\s+(peeled and finely chopped)$/i,
  /^(.*?)\s+(peeled and chopped)$/i,
  /^(.*?)\s+(drained and rinsed)$/i,
  /^(.*?)\s+(leaves picked,\s*stalks finely chopped)$/i,
  /^(.*?)\s+(leaves picked)$/i,
  /^(.*?)\s+((?:finely|roughly|thinly)\s+(?:chopped|diced|minced|sliced|grated|shredded))$/i,
  /^(.*?)\s+(juiced)$/i,
  /^(.*?)\s+(to serve)$/i,
  /^(.*?)\s+(for cooking)$/i,
  /^(.*?)\s+(\d+\s+chopped)$/i,
];

const PREP_SUFFIX_RE = new RegExp(
  `^(.*?),\\s*((?:finely|roughly|thinly)\\s+)?(${PREP_WORDS})$`,
  "i",
);

const PREP_PREFIX_RE = new RegExp(`^((?:finely|roughly|thinly)\\s+)?(${PREP_WORDS})\\s+(.+)$`, "i");

const PREP_ONLY_RE = new RegExp(`^((?:finely|roughly|thinly)\\s+)?(${PREP_WORDS})$`, "i");

/** Units for packs and parts of things: "1 block tofu", "2 sheets puff pastry". */
const PACK_UNITS = [
  "block",
  "sheet",
  "rasher",
  "packet",
  "pack",
  "bag",
  "sachet",
  "knob",
  "head",
  "bulb",
  "stalk",
  "bottle",
  "carton",
];
const PACK_UNIT_PATTERN = PACK_UNITS.map((unit) => `${unit}s?`).join("|");

const KNOWN_UNITS = new Set([
  ...PACK_UNITS,
  ...PACK_UNITS.map((unit) => `${unit}s`),
  "tsp",
  "teaspoon",
  "teaspoons",
  "tbsp",
  "tablespoon",
  "tablespoons",
  "cup",
  "cups",
  "lb",
  "lbs",
  "pound",
  "pounds",
  "oz",
  "ounce",
  "ounces",
  "g",
  "gram",
  "grams",
  "kg",
  "ml",
  "l",
  "liter",
  "litre",
  "clove",
  "cloves",
  "tin",
  "tins",
  "can",
  "cans",
  "jar",
  "jars",
  "pinch",
  "pinches",
  "slice",
  "slices",
  "sprig",
  "sprigs",
  "leaf",
  "leaves",
  "dash",
  "handful",
  "package",
  "pkg",
  "stick",
  "sticks",
]);

function joinNotes(...parts: Array<string | null | undefined>): string | undefined {
  const cleaned = parts.map((part) => part?.trim()).filter((part): part is string => Boolean(part));
  if (cleaned.length === 0) return undefined;
  return cleaned.join("; ");
}

export function cleanExtractedUnit(unit: string | null | undefined): string | null {
  if (unit == null) return null;
  const trimmed = unit.trim().toLowerCase().replace(/\s+/g, " ");
  if (!trimmed) return null;
  // Model noise like unit: "1", or "whole" for "1 whole lemon"
  if (/^\d+(\.\d+)?$/.test(trimmed) || trimmed === "whole") return null;
  if (/^\d+-ounce$/.test(trimmed) || /^\d+ ounce$/.test(trimmed)) return "oz";
  if (KNOWN_UNITS.has(trimmed)) {
    if (trimmed.startsWith("tea")) return "tsp";
    if (trimmed.startsWith("table")) return "tbsp";
    if (trimmed === "pound" || trimmed === "pounds" || trimmed === "lbs") return "lb";
    if (trimmed === "ounce" || trimmed === "ounces") return "oz";
    if (trimmed === "cups") return "cup";
    if (trimmed === "cloves") return "clove";
    if (trimmed === "tins") return "tin";
    if (trimmed === "cans") return "can";
    if (trimmed === "jars") return "jar";
    if (trimmed === "pinches") return "pinch";
    if (trimmed === "slices") return "slice";
    if (trimmed === "sprigs") return "sprig";
    if (trimmed === "sticks") return "stick";
    if (trimmed === "leaves") return "leaf";
    if (trimmed.endsWith("s") && PACK_UNITS.includes(trimmed.slice(0, -1))) {
      return trimmed.slice(0, -1);
    }
    if (trimmed === "grams" || trimmed === "gram") return "g";
    return trimmed;
  }
  // Keep short unknown units that look intentional (e.g. "bunch")
  if (/^[a-z][a-z-]*$/.test(trimmed) && trimmed.length <= 12) return trimmed;
  return null;
}

// The unit must end the word ("1 large egg" has no unit) and may carry a full stop ("1 lb.").
const LEADING_UNIT_RE = new RegExp(
  String.raw`^(tablespoons?|teaspoons?|tbsp|tsp|cups?|pounds?|lbs?|ounces?|oz|grams?|g|kg|ml|l|liters?|litres?|cloves?|tins?|cans?|jars?|bunch(?:es)?|handfuls?|pinch(?:es)?|dash(?:es)?|slices?|sprigs?|sticks?|leaf|leaves|${PACK_UNIT_PATTERN})(?![a-z-])\.?\s*`,
  "i",
);

const AMOUNT_PATTERN = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?`;

/** "1-2 ", "1 – 2 ", "2 to 3 " at the start of a line. */
const RANGE_RE = new RegExp(`^(${AMOUNT_PATTERN})\\s*(?:-|–|to)\\s*(?:${AMOUNT_PATTERN})\\s+`, "i");

/** "salt and pepper" and its usual variants: two ingredients on one line. */
const SALT_AND_PEPPER_RE =
  /^((?:sea |kosher |flaky |table )?salt)\s*(?:and|&)\s*((?:freshly )?(?:ground |cracked )?(?:black |white )?pepper)$/i;

/** A size in brackets straight after the amount: "1 (15-ounce) can beans". */
const LEADING_SIZE_RE = /^\(([^()]*)\)\s*/;

/** Asides in brackets, including one that is never closed. */
const BRACKETED_RE = /\s*\(([^()]*)(?:\)|$)/g;

const METRIC_CAN_RE = /^(\d+(?:\.\d+)?)\s*(g|kg|ml|l)\s+(?:can|cans|tin|tins)\s+(?:of\s+)?(.+)$/i;

const SIZE_PIECE_RE = /^(small|medium|large)\s+piece\s+of\s+(.+)$/i;

/** "1cm piece of ginger": one piece, with its size kept as a note. */
const MEASURED_PIECE_RE = /^(\d+(?:\.\d+)?\s*(?:cm|mm|in|inch|inches))\s+piece\s+(?:of\s+)?(.+)$/i;

/** "piece of pork fillet" after a weight: the cut, bought whole. */
const PIECE_OF_RE = /^piece\s+of\s+(.+)$/i;

/** What can follow the last comma of a line and is a note, not another ingredient. */
const TRAILING_NOTE_RE =
  /^(?:for|to|plus|optional|divided|or|about|approx(?:imately)?|at|if|such as|as needed)\b/i;

function normalizeUnicodeFractions(line: string): string {
  return line
    .replace(/^\u00bd(?=\s)/u, "1/2 ")
    .replace(/^\u00bc(?=\s)/u, "1/4 ")
    .replace(/^\u00be(?=\s)/u, "3/4 ")
    .replace(/^\u2153(?=\s)/u, "1/3 ")
    .replace(/^\u2154(?=\s)/u, "2/3 ");
}

function peelTrailingPrepWithoutComma(name: string): { name: string; prep?: string } {
  for (const pattern of TRAILING_PREP_PATTERNS) {
    const match = name.match(pattern);
    if (match?.[1]?.trim() && match[2]?.trim()) {
      return { name: match[1].trim(), prep: match[2].trim() };
    }
  }
  return { name };
}

export function parseAmountFromUnknown(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;

  let token = normalizeUnicodeFractions(value.trim()).replace(",", ".");
  const wordNumber = token.match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (wordNumber) {
    token = wordNumber[1];
  }

  const parsed = parseNumericAmount(token);
  if (parsed != null) return parsed;

  const embedded = token.match(/-?\d+(?:\.\d+)?/);
  if (embedded) {
    const n = Number(embedded[0]);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseNumericAmount(token: string): number | null {
  const mixed = token.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  }
  const fraction = token.match(/^(\d+)\/(\d+)$/);
  if (fraction) {
    return Number(fraction[1]) / Number(fraction[2]);
  }
  const value = Number(token);
  return Number.isFinite(value) ? value : null;
}

/**
 * Parse a free-text ingredient line such as "1 tablespoon vegetable oil"
 * or "1/4 cup shredded Monterey Jack, divided".
 */
export function parseIngredientLine(line: string): RecipeIngredient | null {
  let rest = normalizeUnicodeFractions(line.trim()).replace(/\s+/g, " ");
  if (!rest) return null;

  const measuredPiece = rest.match(MEASURED_PIECE_RE);
  if (measuredPiece) {
    const refined = refineOneIngredient({
      name: measuredPiece[2].trim(),
      amount: 1,
      unit: "piece",
      notes: measuredPiece[1].replace(/\s+/g, ""),
    });
    return refined[0] ?? null;
  }

  const metricCan = rest.match(METRIC_CAN_RE);
  if (metricCan) {
    const weightNote = `${metricCan[1]}${metricCan[2].toLowerCase()}`;
    const refined = refineOneIngredient({
      name: metricCan[3].trim(),
      amount: 1,
      unit: "can",
      notes: weightNote,
    });
    return refined[0] ?? null;
  }

  // "200g flour" → "200 g flour", so the amount and unit are read like "200 g flour".
  rest = rest.replace(/^(\d+(?:\.\d+)?)(g|kg|ml|l|oz|lbs?)\b/i, "$1 $2");

  let amount: number | null = null;
  let rangeNote: string | undefined;
  const rangeMatch = rest.match(RANGE_RE);
  const amountMatch = rangeMatch
    ? null
    : rest.match(/^(?:(\d+)\s+(\d+\/\d+)|(\d+\/\d+)|(\d+(?:\.\d+)?))\s+/);
  if (rangeMatch) {
    // "1-2 tsp": the first number is the amount, the range goes to notes.
    amount = parseNumericAmount(rangeMatch[1].replace(/\s+/g, " "));
    rangeNote = rangeMatch[0].trim();
    rest = rest.slice(rangeMatch[0].length).trim();
  } else if (amountMatch) {
    if (amountMatch[1] && amountMatch[2]) {
      amount = parseNumericAmount(`${amountMatch[1]} ${amountMatch[2]}`);
    } else if (amountMatch[3]) {
      amount = parseNumericAmount(amountMatch[3]);
    } else if (amountMatch[4]) {
      amount = parseNumericAmount(amountMatch[4]);
    }
    rest = rest.slice(amountMatch[0].length).trim();
  }

  let sizeNote: string | undefined;
  const sizeMatch = rest.match(LEADING_SIZE_RE);
  if (sizeMatch) {
    sizeNote = sizeMatch[1].trim() || undefined;
    rest = rest.slice(sizeMatch[0].length).trim();
  }

  let unit: string | null = null;
  const unitMatch = rest.match(LEADING_UNIT_RE);
  if (unitMatch) {
    unit = cleanExtractedUnit(unitMatch[1].replace(/\.$/, ""));
    rest = rest.slice(unitMatch[0].length).trim();
  }

  rest = rest.replace(/^of\s+/i, "").trim();

  if (!rest) return null;

  const refined = refineOneIngredient({
    name: rest,
    amount,
    unit,
    notes: joinNotes(rangeNote, sizeNote),
  });
  return refined[0] ?? null;
}

function isPrepOnly(part: string): boolean {
  return PREP_ONLY_RE.test(part.trim());
}

/**
 * Split model mistakes like "beef, onion, chili powder" into separate ingredients,
 * and move prep phrases into `notes`.
 */
export function refineExtractedIngredients(ingredients: RecipeIngredient[]): RecipeIngredient[] {
  return ingredients
    .flatMap(splitSaltAndPepper)
    .flatMap((ingredient) => refineOneIngredient(ingredient));
}

/** "salt and black pepper, to taste" is two ingredients with the same notes. */
function splitSaltAndPepper(ingredient: RecipeIngredient): RecipeIngredient[] {
  const match = ingredient.name.trim().match(SALT_AND_PEPPER_RE);
  if (!match) return [ingredient];
  return [match[1], match[2]].map((name) => ({
    name,
    amount: null,
    unit: null,
    ...(ingredient.notes ? { notes: ingredient.notes } : {}),
  }));
}

function mergeIngredientNotes(
  ingredient: RecipeIngredient,
  extraNotes: string | undefined,
): RecipeIngredient {
  if (!extraNotes) return ingredient;
  const notes = joinNotes(ingredient.notes, extraNotes);
  return notes ? { ...ingredient, notes } : ingredient;
}

function looksLikeFullIngredientLine(name: string): boolean {
  return /^(?:\d+|½|\d+\/\d|\d+\s+\d+\/\d)/u.test(name.trim());
}

/** Normalize one vision/structure ingredient row (string or partial JSON). */
/** A length given as the unit: "cm", "cm piece", "inch piece". */
const SIZE_UNIT_RE = /^(cm|mm|inch|in)\.?(?:\s+piece)?$/i;
const JUICE_OF_RE = /^(?:juice|zest|juice and zest) of (\d+\/\d+|\d+(?:\.\d+)?|[½¼¾])/i;
const SIZE_WORD_RE = /^(small|medium|large|big|extra[- ]large)$/i;

export function coerceVisionIngredient(item: unknown): RecipeIngredient | null {
  if (typeof item === "string") {
    const trimmed = item.trim();
    if (!trimmed) return null;
    return (
      parseIngredientLine(trimmed) ?? {
        name: trimmed.toLowerCase(),
        amount: null,
        unit: null,
      }
    );
  }
  if (!item || typeof item !== "object") return null;

  const record = item as Record<string, unknown>;
  const extraNotes =
    typeof record.notes === "string" && record.notes.trim() ? record.notes.trim() : undefined;
  const nameRaw = typeof record.name === "string" ? record.name.trim() : "";
  if (!nameRaw) return null;

  // "lemon juice" with notes "juice of 1": the count sits in the notes.
  const juiceOf =
    record.amount == null && extraNotes ? JUICE_OF_RE.exec(extraNotes)?.[1] : undefined;
  const amountFromField = parseAmountFromUnknown(record.amount ?? juiceOf);

  // "2cm piece of ginger" split as amount 2, unit "cm piece": one piece, its size a note.
  const sizeUnit = typeof record.unit === "string" ? SIZE_UNIT_RE.exec(record.unit.trim()) : null;
  if (sizeUnit && amountFromField != null) {
    const length = sizeUnit[1].toLowerCase();
    const size = length.startsWith("in")
      ? `${amountFromField} inch`
      : `${amountFromField}${length}`;
    const refined = refineOneIngredient({
      name: nameRaw,
      amount: 1,
      unit: "piece",
      notes: extraNotes ? `${size}, ${extraNotes}` : size,
    });
    return refined[0] ?? null;
  }

  // "8 small tortillas" split as unit "small": a size is a note, not a unit.
  const sizeWord =
    typeof record.unit === "string" ? SIZE_WORD_RE.exec(record.unit.trim())?.[0] : undefined;
  if (sizeWord) {
    const size = sizeWord.toLowerCase();
    return coerceVisionIngredient({
      ...record,
      unit: null,
      notes: extraNotes ? `${size}, ${extraNotes}` : size,
    });
  }

  const unitFromField =
    record.unit == null || record.unit === "" ? null : cleanExtractedUnit(String(record.unit));

  if (looksLikeFullIngredientLine(nameRaw) || (amountFromField == null && !unitFromField)) {
    const fromName = parseIngredientLine(nameRaw);
    if (fromName) return mergeIngredientNotes(fromName, extraNotes);
  }

  // The model already split the line: keep its unit, even one the line parser doesn't know
  // ("block", "rasher"). Rebuilding the line would push an unknown unit into the name.
  if (unitFromField) {
    const refined = refineOneIngredient({
      name: nameRaw,
      amount: amountFromField,
      unit: unitFromField,
      notes: extraNotes,
    });
    return refined[0] ?? null;
  }

  const rebuilt = [amountFromField, unitFromField, nameRaw]
    .filter((part) => part != null && part !== "")
    .join(" ");
  const fromRebuilt = parseIngredientLine(rebuilt);
  if (fromRebuilt) return mergeIngredientNotes(fromRebuilt, extraNotes);

  const refined = refineOneIngredient({
    name: nameRaw,
    amount: amountFromField,
    unit: unitFromField,
    notes: extraNotes,
  });
  return refined[0] ?? null;
}

function refineOneIngredient(ingredient: RecipeIngredient): RecipeIngredient[] {
  let name = ingredient.name.trim().toLowerCase().replace(/\s+/g, " ");
  if (!name) return [];

  let notes = ingredient.notes?.trim() || undefined;
  const amount = ingredient.amount;
  let unit = cleanExtractedUnit(ingredient.unit);

  const asides: string[] = [];
  const withoutAsides = name
    .replace(BRACKETED_RE, (_, inner: string) => {
      if (inner.trim()) asides.push(inner.trim());
      return " ";
    })
    .replace(/^[\s.,;:]+|[\s,;:]+$/g, "")
    .replace(/\s+/g, " ");
  if (withoutAsides && withoutAsides !== name) {
    return refineOneIngredient({
      name: withoutAsides,
      amount,
      unit,
      notes: joinNotes(notes, ...asides),
    });
  }

  const suffixPrep = name.match(PREP_SUFFIX_RE);
  if (suffixPrep) {
    name = suffixPrep[1].trim();
    const prep = [suffixPrep[2]?.trim(), suffixPrep[3]?.trim()].filter(Boolean).join(" ");
    notes = joinNotes(notes, prep);
    return refineOneIngredient({ name, amount, unit, notes });
  }

  const pieceOf = name.match(PIECE_OF_RE);
  if (pieceOf) {
    return refineOneIngredient({
      name: pieceOf[1].trim(),
      amount,
      unit,
      notes: joinNotes("in one piece", notes),
    });
  }

  const lastComma = name.lastIndexOf(",");
  if (lastComma > 0) {
    const tail = name.slice(lastComma + 1).trim();
    if (TRAILING_NOTE_RE.test(tail)) {
      return refineOneIngredient({
        name: name.slice(0, lastComma).trim(),
        amount,
        unit,
        notes: joinNotes(tail, notes),
      });
    }
  }

  const sizePiece = name.match(SIZE_PIECE_RE);
  if (sizePiece) {
    name = sizePiece[2].trim();
    notes = joinNotes(notes, `${sizePiece[1]} piece`);
    return refineOneIngredient({ name, amount, unit, notes });
  }

  const trailingPrep = peelTrailingPrepWithoutComma(name);
  if (trailingPrep.prep) {
    name = trailingPrep.name;
    notes = joinNotes(notes, trailingPrep.prep);
    return refineOneIngredient({ name, amount, unit, notes });
  }

  if (name.includes(",")) {
    const parts = name
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);

    if (parts.length === 2 && !isPrepOnly(parts[1])) {
      const second = parts[1];
      const looksLikePrepNote =
        /(?:finely|roughly|thinly|stalks|picked|chopped|diced|minced|drained|rinsed|peeled|juiced|serve)/i.test(
          second,
        );
      if (looksLikePrepNote) {
        name = parts[0];
        notes = joinNotes(notes, second);
        return refineOneIngredient({ name, amount, unit, notes });
      }
    }
  }

  if (name.includes(",")) {
    const parts = name
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);

    if (parts.length >= 2 && parts.every((part) => !isPrepOnly(part))) {
      // Amounts on merged rows are unreliable — drop them when splitting.
      return parts.flatMap((part) =>
        refineOneIngredient({ name: part, amount: null, unit: null, notes: undefined }),
      );
    }
  }

  const prefixPrep = name.match(PREP_PREFIX_RE);
  if (prefixPrep) {
    const prep = [prefixPrep[1]?.trim(), prefixPrep[2]?.trim()].filter(Boolean).join(" ");
    name = prefixPrep[3].trim();
    notes = joinNotes(notes, prep);
  }

  // "3 garlic cloves" with no explicit unit → peel trailing clove(s).
  if (!unit) {
    const cloveMatch = name.match(/^(.*?)\s+cloves?$/i);
    if (cloveMatch?.[1]) {
      name = cloveMatch[1].trim();
      unit = "clove";
    }
  }

  return [{ name, amount, unit, notes }];
}
