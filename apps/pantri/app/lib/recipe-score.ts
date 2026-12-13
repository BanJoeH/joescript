import { getCanonicalIngredientName } from "~/lib/ingredient-name";
import type { ExtractedRecipe } from "~/services/extract.server";

export type ExpectedIngredient = {
  name: string;
  /** Other names that count as the same ingredient. */
  alternatives?: string[];
  /** Checked when present; `null` means "no amount on the page". */
  amount?: number | null;
  unit?: string | null;
};

export type ExpectedRecipe = {
  about?: string;
  /** The page has no recipe: the import should come back empty. */
  empty?: boolean;
  name?: string;
  servings?: number | null;
  /** Cookbook title and printed page number, for photo imports. */
  book?: string | null;
  page?: string | null;
  description?: { present: boolean; maxLength?: number; mustNotInclude?: string[] };
  ingredients?: ExpectedIngredient[];
  /** Must not appear in the recipe name or any ingredient name. */
  forbidden?: string[];
  /** Must not appear in any step. */
  forbiddenInSteps?: string[];
  steps?: { min: number; max: number };
  /** Every ingredient whose expected amount is null must come back with no amount. */
  noInventedAmounts?: boolean;
};

export type Check = { label: string; pass: number; detail?: string };

export type CaseScore = {
  /** 0–1: the mean of the checks. */
  score: number;
  checks: Check[];
};

const canonical = (name: string) =>
  getCanonicalIngredientName(name.replace(/[^\p{L}\p{N}\s-]/gu, ""));

function namesMatch(actual: string, expected: ExpectedIngredient, loose: boolean): boolean {
  const a = canonical(actual);
  return [expected.name, ...(expected.alternatives ?? [])].some((candidate) => {
    const e = canonical(candidate);
    if (a === e) return true;
    return loose && (a.includes(e) || e.includes(a));
  });
}

/** Pair each expected ingredient with at most one extracted one: exact names first, then containment. */
function matchIngredients(
  actual: ExtractedRecipe["ingredients"],
  expected: ExpectedIngredient[],
): Map<number, number> {
  const pairs = new Map<number, number>();
  const used = new Set<number>();
  for (const loose of [false, true]) {
    expected.forEach((item, e) => {
      if (pairs.has(e)) return;
      const a = actual.findIndex((ing, i) => !used.has(i) && namesMatch(ing.name, item, loose));
      if (a !== -1) {
        pairs.set(e, a);
        used.add(a);
      }
    });
  }
  return pairs;
}

const sameAmount = (a: number | null, e: number | null) =>
  a === e || (a != null && e != null && Math.abs(a - e) <= 0.02 * Math.max(1, Math.abs(e)));

const ratio = (hits: number, total: number) => (total === 0 ? 1 : hits / total);

const includesAny = (text: string, needles: string[]) => {
  const lower = text.toLowerCase();
  return needles.filter((needle) => lower.includes(needle.toLowerCase()));
};

function finish(checks: Check[]): CaseScore {
  const score = checks.reduce((sum, check) => sum + check.pass, 0) / Math.max(1, checks.length);
  return { score, checks };
}

/** `recipe` is null when the import threw (the app shows "couldn't find a recipe"). */
export function scoreRecipe(recipe: ExtractedRecipe | null, expected: ExpectedRecipe): CaseScore {
  const checks: Check[] = [];

  if (expected.empty) {
    const empty = !recipe || (recipe.ingredients.length === 0 && recipe.steps.length === 0);
    checks.push({
      label: "no recipe found",
      pass: empty ? 1 : 0,
      detail: empty
        ? undefined
        : `got "${recipe?.name}" with ${recipe?.ingredients.length} ingredients`,
    });
    return finish(checks);
  }

  if (!recipe) {
    return finish([{ label: "imported", pass: 0, detail: "import failed" }]);
  }

  if (expected.name !== undefined) {
    const pass = recipe.name.trim().toLowerCase() === expected.name.trim().toLowerCase();
    checks.push({ label: "name", pass: pass ? 1 : 0, detail: pass ? undefined : recipe.name });
  }

  if (expected.servings !== undefined) {
    const pass = recipe.servings === expected.servings;
    checks.push({
      label: "servings",
      pass: pass ? 1 : 0,
      detail: pass ? undefined : `got ${recipe.servings}, want ${expected.servings}`,
    });
  }

  for (const field of ["book", "page"] as const) {
    const want = expected[field];
    if (want === undefined) continue;
    const got = recipe[field] ?? null;
    const pass = (got?.trim().toLowerCase() ?? null) === (want?.trim().toLowerCase() ?? null);
    checks.push({
      label: field,
      pass: pass ? 1 : 0,
      detail: pass ? undefined : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`,
    });
  }

  if (expected.description) {
    const { present, maxLength, mustNotInclude = [] } = expected.description;
    const text = recipe.description ?? "";
    const problems: string[] = [];
    if (present && !text) problems.push("missing");
    if (!present && text) problems.push("should be empty");
    if (maxLength && text.length > maxLength) problems.push(`${text.length} chars`);
    const bad = includesAny(text, mustNotInclude);
    if (bad.length) problems.push(`mentions ${bad.join(", ")}`);
    checks.push({
      label: "description",
      pass: problems.length ? 0 : 1,
      detail: problems.join("; ") || undefined,
    });
  }

  if (expected.ingredients) {
    const pairs = matchIngredients(recipe.ingredients, expected.ingredients);
    const missing = expected.ingredients.filter((_, e) => !pairs.has(e)).map((item) => item.name);
    const matched = new Set(pairs.values());
    const extra = recipe.ingredients.filter((_, i) => !matched.has(i)).map((item) => item.name);

    checks.push({
      label: "ingredients found",
      pass: ratio(pairs.size, expected.ingredients.length),
      detail: missing.length ? `missing ${missing.join(", ")}` : undefined,
    });
    checks.push({
      label: "no extra ingredients",
      pass: ratio(recipe.ingredients.length - extra.length, recipe.ingredients.length),
      detail: extra.length ? `extra ${extra.join(", ")}` : undefined,
    });

    let quantityChecks = 0;
    let quantityHits = 0;
    const wrong: string[] = [];
    for (const [e, a] of pairs) {
      const want = expected.ingredients[e];
      const got = recipe.ingredients[a];
      if (want.amount !== undefined) {
        quantityChecks += 1;
        if (sameAmount(got.amount, want.amount)) quantityHits += 1;
        else wrong.push(`${want.name} amount ${got.amount}≠${want.amount}`);
      }
      if (want.unit !== undefined) {
        quantityChecks += 1;
        if ((got.unit ?? null) === want.unit) quantityHits += 1;
        else wrong.push(`${want.name} unit ${got.unit}≠${want.unit}`);
      }
    }
    checks.push({
      label: "amounts and units",
      pass: ratio(quantityHits, quantityChecks),
      detail: wrong.length ? wrong.join("; ") : undefined,
    });

    if (expected.noInventedAmounts) {
      const invented = [...pairs]
        .filter(
          ([e, a]) =>
            expected.ingredients?.[e].amount === null && recipe.ingredients[a].amount != null,
        )
        .map(([, a]) => recipe.ingredients[a].name);
      checks.push({
        label: "no invented amounts",
        pass: invented.length ? 0 : 1,
        detail: invented.length ? invented.join(", ") : undefined,
      });
    }
  }

  if (expected.forbidden?.length) {
    const hay = [recipe.name, ...recipe.ingredients.map((item) => item.name)].join(" | ");
    const found = includesAny(hay, expected.forbidden);
    checks.push({
      label: "nothing from outside the recipe",
      pass: found.length ? 0 : 1,
      detail: found.length ? found.join(", ") : undefined,
    });
  }

  if (expected.forbiddenInSteps?.length) {
    const found = includesAny(
      recipe.steps.map((step) => step.text).join(" | "),
      expected.forbiddenInSteps,
    );
    checks.push({
      label: "no invented steps",
      pass: found.length ? 0 : 1,
      detail: found.length ? found.join(", ") : undefined,
    });
  }

  if (expected.steps) {
    const count = recipe.steps.length;
    const pass = count >= expected.steps.min && count <= expected.steps.max;
    checks.push({
      label: "step count",
      pass: pass ? 1 : 0,
      detail: pass ? undefined : `${count} steps, want ${expected.steps.min}–${expected.steps.max}`,
    });
  }

  return finish(checks);
}

/** Expectations for a real page, taken from its own schema.org recipe data. */
export function expectedFromJsonLd(recipe: ExtractedRecipe): ExpectedRecipe {
  return {
    name: recipe.name,
    servings: recipe.servings,
    ingredients: recipe.ingredients.map((item) => ({
      name: item.name,
      amount: item.amount,
      unit: item.unit,
    })),
    steps: { min: Math.max(1, recipe.steps.length - 1), max: recipe.steps.length + 1 },
  };
}
