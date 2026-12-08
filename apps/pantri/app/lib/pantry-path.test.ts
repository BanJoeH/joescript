import { describe, expect, it } from "vitest";

import { hidesPhoneDock, usesWideLayout } from "./pantry-path";

describe("usesWideLayout", () => {
  it("widens the planning page and a recipe", () => {
    expect(usesWideLayout("/p/shopping", "p")).toBe(true);
    expect(usesWideLayout("/p/recipes/", "p")).toBe(true);
    expect(usesWideLayout("/p/recipes/abc", "p")).toBe(true);
  });

  it("keeps forms, settings and In the shop narrow", () => {
    expect(usesWideLayout("/p/shopping/sorted", "p")).toBe(false);
    expect(usesWideLayout("/p/recipes/new", "p")).toBe(false);
    expect(usesWideLayout("/p/recipes/import-photos", "p")).toBe(false);
    expect(usesWideLayout("/p/recipes/add", "p")).toBe(false);
    expect(usesWideLayout("/p/recipes/abc/edit", "p")).toBe(false);
    expect(usesWideLayout("/p/settings", "p")).toBe(false);
    expect(usesWideLayout("/p", "p")).toBe(false);
  });
});

describe("hidesPhoneDock", () => {
  it("hides the dock on a recipe, its edit form and a new recipe", () => {
    expect(hidesPhoneDock("/p/recipes/abc", "p")).toBe(true);
    expect(hidesPhoneDock("/p/recipes/abc/edit", "p")).toBe(true);
    expect(hidesPhoneDock("/p/recipes/new/", "p")).toBe(true);
  });

  it("keeps it everywhere else", () => {
    expect(hidesPhoneDock("/p/recipes", "p")).toBe(false);
    expect(hidesPhoneDock("/p/shopping", "p")).toBe(false);
    expect(hidesPhoneDock("/p/recipes/add", "p")).toBe(false);
    expect(hidesPhoneDock("/p/recipes/tidy", "p")).toBe(false);
    expect(hidesPhoneDock("/p/recipes/import-photos", "p")).toBe(false);
    expect(hidesPhoneDock("/p/settings", "p")).toBe(false);
  });
});
