import { beforeEach, describe, expect, it, vi } from "vitest";

import { RECIPES_VIEW_KEY, readRecipesView, writeRecipesView } from "./recipes-view-preference";

describe("recipes view preference", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
  });

  it("defaults to the compact list", () => {
    expect(readRecipesView()).toBe("list");
  });

  it("remembers tiles, and treats anything else as the list", () => {
    writeRecipesView("tiles");
    expect(readRecipesView()).toBe("tiles");
    localStorage.setItem(RECIPES_VIEW_KEY, "grid");
    expect(readRecipesView()).toBe("list");
  });
});
