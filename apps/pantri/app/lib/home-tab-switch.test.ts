import { describe, expect, it } from "vitest";

import { homeTabFromPath, resolveHomeTab } from "./home-tab-switch";

describe("homeTabFromPath", () => {
  it("names the home tab a path shows", () => {
    expect(homeTabFromPath("/p1/shopping", "p1")).toBe("shopping");
    expect(homeTabFromPath("/p1/recipes/", "p1")).toBe("recipes");
  });

  it("is null off the home tabs", () => {
    expect(homeTabFromPath("/p1/recipes/r1", "p1")).toBeNull();
    expect(homeTabFromPath("/p1/shopping/sorted", "p1")).toBeNull();
    expect(homeTabFromPath("/p2/shopping", "p1")).toBeNull();
  });
});

describe("resolveHomeTab", () => {
  it("shows a switch before the URL catches up", () => {
    expect(resolveHomeTab("/p1/shopping", "p1", { pantryId: "p1", tab: "recipes" })).toBe(
      "recipes",
    );
  });

  it("follows the URL with no switch in flight", () => {
    expect(resolveHomeTab("/p1/recipes", "p1", null)).toBe("recipes");
  });

  it("ignores a switch off the home tabs or for another pantry", () => {
    expect(resolveHomeTab("/p1/settings", "p1", { pantryId: "p1", tab: "recipes" })).toBeNull();
    expect(resolveHomeTab("/p1/shopping", "p1", { pantryId: "p2", tab: "recipes" })).toBe(
      "shopping",
    );
  });
});
