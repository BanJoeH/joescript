import { describe, expect, it } from "vitest";

import { normalizeExtracted } from "~/services/extract.server";

describe("normalizeExtracted (photo / structure JSON)", () => {
  it("keeps description from model JSON when present", () => {
    expect(
      normalizeExtracted({
        name: "Banana bread",
        description: "  A moist loaf from the cookbook intro.  ",
        servings: 8,
        ingredients: [{ name: "flour", amount: 2, unit: "cup" }],
        steps: [{ order: 1, text: "Mix and bake." }],
      }),
    ).toMatchObject({
      name: "Banana bread",
      description: "A moist loaf from the cookbook intro.",
      servings: 8,
    });
  });

  it("re-parses vision ingredients that embed amounts in name", () => {
    expect(
      normalizeExtracted({
        name: "Stew",
        ingredients: [{ name: "2 tbsp olive oil", amount: null, unit: null }],
        steps: [{ order: 1, text: "Cook." }],
      }).ingredients[0],
    ).toEqual({
      name: "olive oil",
      amount: 2,
      unit: "tbsp",
    });
  });

  it("omits blank description", () => {
    expect(
      normalizeExtracted({
        name: "Toast",
        description: "   ",
        ingredients: [{ name: "bread", amount: 2, unit: null }],
        steps: [{ order: 1, text: "Toast it." }],
      }).description,
    ).toBeUndefined();
  });

  it("keeps a printed page number and cookbook title", () => {
    expect(
      normalizeExtracted({
        name: "Dal",
        book: " Dishoom ",
        page: 97,
        ingredients: [{ name: "lentils", amount: 1, unit: "cup" }],
        steps: [{ order: 1, text: "Simmer." }],
      }),
    ).toMatchObject({ book: "Dishoom", page: "97" });
  });

  it("tidies page ranges and drops anything that isn't a page number", () => {
    const recipe = (page: unknown, book: unknown = null) =>
      normalizeExtracted({ name: "Dal", book, page, ingredients: [], steps: [] });
    expect(recipe("p. 96 – 97").page).toBe("96-97");
    expect(recipe("Serves 4").page).toBeUndefined();
    expect(recipe("12", "null").book).toBeUndefined();
  });
});

describe("normalizeExtracted recipe name", () => {
  it("gives a title printed in capitals normal capitals", () => {
    expect(
      normalizeExtracted({ name: "PORK & APPLE SAUCE GLAZED CARROTS, BROWN RICE & GREENS" }).name,
    ).toBe("Pork & apple sauce glazed carrots, brown rice & greens");
  });

  it("leaves a mixed-case title alone", () => {
    expect(normalizeExtracted({ name: "Rich Slow-Cooked Bolognese" }).name).toBe(
      "Rich Slow-Cooked Bolognese",
    );
  });
});
