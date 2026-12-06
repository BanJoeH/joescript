import { describe, expect, it } from "vitest";

import {
  clearRecipeDraft,
  parseRecipeDraft,
  RECIPE_DRAFT_MAX_AGE_MS,
  type RecipeFormValues,
  readRecipeDraftRaw,
  recipeDraftKey,
  saveRecipeDraft,
  subscribeRecipeDrafts,
} from "./recipe-draft";

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

const empty: RecipeFormValues = {
  name: "",
  description: "",
  link: "",
  servings: "",
  ingredients: [],
  steps: [],
};

const typed: RecipeFormValues = {
  ...empty,
  name: "Pancakes",
  ingredients: [{ name: "flour", amount: 200, unit: "g", notes: "" }],
  steps: [{ order: 0, text: "Whisk." }],
};

const key = recipeDraftKey("p1");

describe("recipe drafts", () => {
  it("keys new recipes and edits separately", () => {
    expect(recipeDraftKey("p1")).not.toBe(recipeDraftKey("p1", "r1"));
  });

  it("saves typed work and reads it back", () => {
    const storage = memoryStorage();
    saveRecipeDraft(key, empty, typed, storage, 1000);
    const raw = readRecipeDraftRaw(key, storage);
    expect(parseRecipeDraft(raw, empty, 2000)).toEqual({ values: typed, savedAt: 1000 });
  });

  it("tells subscribers when a draft is saved or cleared", () => {
    const storage = memoryStorage();
    let calls = 0;
    const unsubscribe = subscribeRecipeDrafts(() => calls++);
    saveRecipeDraft(key, empty, typed, storage);
    clearRecipeDraft(key, storage);
    unsubscribe();
    saveRecipeDraft(key, empty, typed, storage);
    expect(calls).toBe(2);
  });

  it("forgets the draft once the form is back where it started", () => {
    const storage = memoryStorage();
    saveRecipeDraft(key, empty, typed, storage);
    // Blank rows the form always shows don't count as changes.
    saveRecipeDraft(
      key,
      empty,
      {
        ...empty,
        ingredients: [{ name: " ", amount: null, unit: null, notes: "" }],
        steps: [{ order: 0, text: "" }],
      },
      storage,
    );
    expect(storage.items.size).toBe(0);
  });

  it("doesn't offer an edit draft when the recipe has changed since", () => {
    const storage = memoryStorage();
    const original = { ...typed, name: "Pancakes" };
    saveRecipeDraft(key, original, { ...original, servings: "4" }, storage);
    const raw = readRecipeDraftRaw(key, storage);
    expect(parseRecipeDraft(raw, original)).not.toBeNull();
    expect(parseRecipeDraft(raw, { ...original, name: "Crêpes" })).toBeNull();
  });

  it("ignores old or unreadable drafts", () => {
    const storage = memoryStorage();
    saveRecipeDraft(key, empty, typed, storage, 0);
    const raw = readRecipeDraftRaw(key, storage);
    expect(parseRecipeDraft(raw, empty, RECIPE_DRAFT_MAX_AGE_MS + 1)).toBeNull();
    expect(parseRecipeDraft("{not json", empty)).toBeNull();
    expect(
      parseRecipeDraft(JSON.stringify({ v: 1, savedAt: Date.now(), base: "x", values: {} }), empty),
    ).toBeNull();
    expect(parseRecipeDraft(null, empty)).toBeNull();
  });

  it("clears on request and copes without storage", () => {
    const storage = memoryStorage();
    saveRecipeDraft(key, empty, typed, storage);
    clearRecipeDraft(key, storage);
    expect(storage.items.size).toBe(0);
    expect(() => saveRecipeDraft(key, empty, typed, null)).not.toThrow();
    expect(readRecipeDraftRaw(key, null)).toBeNull();
  });
});
