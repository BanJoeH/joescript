import { describe, expect, it } from "vitest";

import { formatRecipeSource, suggestSourceFromName } from "~/lib/recipe-source";

describe("formatRecipeSource", () => {
  it("joins the book and page", () => {
    expect(formatRecipeSource("Ottolenghi Simple", "97")).toBe("Ottolenghi Simple · p. 97");
  });

  it("uses pp. for a page range", () => {
    expect(formatRecipeSource("Dishoom", "96-97")).toBe("Dishoom · pp. 96-97");
  });

  it("shows whichever part is set", () => {
    expect(formatRecipeSource("Dishoom", null)).toBe("Dishoom");
    expect(formatRecipeSource(" ", "12")).toBe("p. 12");
  });

  it("is null when neither is set", () => {
    expect(formatRecipeSource(null, undefined)).toBeNull();
    expect(formatRecipeSource("", " ")).toBeNull();
  });
});

describe("suggestSourceFromName", () => {
  it.each([
    ["Chicken curry (Dishoom p. 97)", "Chicken curry", "Dishoom", "97"],
    ["Chicken curry (Dishoom, pg 97)", "Chicken curry", "Dishoom", "97"],
    ["Dal (Dishoom page 97)", "Dal", "Dishoom", "97"],
    ["Dal (Dishoom p97)", "Dal", "Dishoom", "97"],
    ["Dal (Dishoom 97)", "Dal", "Dishoom", "97"],
    ["Dal (Dishoom pp 96 - 97)", "Dal", "Dishoom", "96-97"],
    ["Dal [Ottolenghi Simple, 12]", "Dal", "Ottolenghi Simple", "12"],
    ["Dal (p. 12)", "Dal", "", "12"],
    ["Dal (Dishoom)", "Dal", "Dishoom", ""],
    ["Dal - Dishoom p97", "Dal", "Dishoom", "97"],
    ["Pasta (Jamie's 30 Minute Meals p 40)", "Pasta", "Jamie's 30 Minute Meals", "40"],
  ])("reads %s", (input, name, book, page) => {
    expect(suggestSourceFromName(input)).toEqual({ name, book, page });
  });

  it("leaves names without a trailing note alone", () => {
    expect(suggestSourceFromName("Chilli con carne")).toBeNull();
    expect(suggestSourceFromName("Salt-and-pepper tofu")).toBeNull();
    expect(suggestSourceFromName("Bread - quick")).toBeNull();
    expect(suggestSourceFromName("(Dishoom p97)")).toBeNull();
  });
});
