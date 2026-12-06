import type { RecipeIngredient, RecipeStep } from "~/lib/recipe-schema";

/** What the recipe form holds: the text fields as typed, plus ingredients and steps. */
export type RecipeFormValues = {
  name: string;
  description: string;
  link: string;
  servings: string;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
};

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type StoredDraft = {
  v: 1;
  savedAt: number;
  /** The form's starting values, so a draft of an edit isn't restored over newer changes. */
  base: string;
  values: RecipeFormValues;
};

const PREFIX = "pantri:recipe-draft:";
/** Drafts older than this are dropped rather than restored. */
export const RECIPE_DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export function recipeDraftKey(pantryId: string, recipeId?: string): string {
  return `${PREFIX}${pantryId}:${recipeId ?? "new"}`;
}

/** A stable fingerprint of what would be saved: blank rows and row order fields ignored. */
export function recipeValuesFingerprint(values: RecipeFormValues): string {
  return JSON.stringify([
    values.name.trim(),
    values.description.trim(),
    values.link.trim(),
    values.servings.trim(),
    values.ingredients
      .filter(
        (ingredient) => ingredient.name.trim() || ingredient.amount != null || ingredient.unit,
      )
      .map((ingredient) => [
        ingredient.name.trim(),
        ingredient.amount ?? null,
        ingredient.unit ?? null,
        ingredient.notes?.trim() ?? "",
      ]),
    values.steps.map((step) => step.text.trim()).filter(Boolean),
  ]);
}

function defaultStorage(): DraftStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Keep the form's values, or forget them once they match where the form started
 * (nothing left to lose).
 */
export function saveRecipeDraft(
  key: string,
  base: RecipeFormValues,
  values: RecipeFormValues,
  storage: DraftStorage | null = defaultStorage(),
  now = Date.now(),
): void {
  if (!storage) return;
  try {
    const baseFingerprint = recipeValuesFingerprint(base);
    if (recipeValuesFingerprint(values) === baseFingerprint) {
      storage.removeItem(key);
      return;
    }
    const draft: StoredDraft = { v: 1, savedAt: now, base: baseFingerprint, values };
    storage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: drafts are a nicety, the form still works.
  }
}

/** The saved draft for this form, if it was made from the same starting point and is recent. */
export function loadRecipeDraft(
  key: string,
  base: RecipeFormValues,
  storage: DraftStorage | null = defaultStorage(),
  now = Date.now(),
): { values: RecipeFormValues; savedAt: number } | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Partial<StoredDraft>;
    const usable =
      draft.v === 1 &&
      typeof draft.savedAt === "number" &&
      now - draft.savedAt < RECIPE_DRAFT_MAX_AGE_MS &&
      draft.base === recipeValuesFingerprint(base) &&
      isFormValues(draft.values) &&
      recipeValuesFingerprint(draft.values) !== draft.base;
    if (!usable || !draft.values || draft.savedAt === undefined) {
      storage.removeItem(key);
      return null;
    }
    return { values: draft.values, savedAt: draft.savedAt };
  } catch {
    return null;
  }
}

export function clearRecipeDraft(key: string, storage: DraftStorage | null = defaultStorage()) {
  try {
    storage?.removeItem(key);
  } catch {
    // Nothing to do.
  }
}

function isFormValues(value: unknown): value is RecipeFormValues {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.name === "string" &&
    typeof v.description === "string" &&
    typeof v.link === "string" &&
    typeof v.servings === "string" &&
    Array.isArray(v.ingredients) &&
    v.ingredients.every(
      (ingredient) =>
        ingredient && typeof ingredient === "object" && typeof ingredient.name === "string",
    ) &&
    Array.isArray(v.steps) &&
    v.steps.every((step) => step && typeof step === "object" && typeof step.text === "string")
  );
}
