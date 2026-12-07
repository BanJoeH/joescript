import type { RecipeIngredient, RecipeStep } from "~/lib/recipe-schema";

/** What the recipe form holds: the text fields as typed, plus ingredients and steps. */
export type RecipeFormValues = {
  name: string;
  description: string;
  link: string;
  /** Cookbook title. Missing from drafts saved before cookbook sources existed. */
  book?: string;
  /** Page in the cookbook. */
  page?: string;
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
  const book = values.book?.trim() ?? "";
  const page = values.page?.trim() ?? "";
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
    // Only when set, so drafts saved before these fields existed still match.
    ...(book || page ? [book, page] : []),
  ]);
}

function defaultStorage(): DraftStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// Lets the form re-render when a draft is saved or cleared (here or in another tab).
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeRecipeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined") window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", listener);
  };
}

/** The stored draft as text, for `useSyncExternalStore` (a string compares by value). */
export function readRecipeDraftRaw(
  key: string,
  storage: DraftStorage | null = defaultStorage(),
): string | null {
  try {
    return storage?.getItem(key) ?? null;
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
    } else {
      const draft: StoredDraft = { v: 1, savedAt: now, base: baseFingerprint, values };
      storage.setItem(key, JSON.stringify(draft));
    }
    notify();
  } catch {
    // Storage full or blocked: drafts are a nicety, the form still works.
  }
}

/**
 * A stored draft worth offering: made from the same starting point (so an edit
 * draft isn't offered over newer changes to the recipe), recent, and well formed.
 */
export function parseRecipeDraft(
  raw: string | null,
  base: RecipeFormValues,
  now = Date.now(),
): { values: RecipeFormValues; savedAt: number } | null {
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw) as Partial<StoredDraft>;
    const baseFingerprint = recipeValuesFingerprint(base);
    if (
      draft.v !== 1 ||
      typeof draft.savedAt !== "number" ||
      now - draft.savedAt >= RECIPE_DRAFT_MAX_AGE_MS ||
      draft.base !== baseFingerprint ||
      !isFormValues(draft.values) ||
      recipeValuesFingerprint(draft.values) === baseFingerprint
    ) {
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
    notify();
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
    (v.book === undefined || typeof v.book === "string") &&
    (v.page === undefined || typeof v.page === "string") &&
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
