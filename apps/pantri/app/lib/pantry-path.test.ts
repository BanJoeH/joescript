import { describe, expect, it } from "vitest";

import { usesWideLayout } from "./pantry-path";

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
