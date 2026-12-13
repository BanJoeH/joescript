import { describe, expect, it } from "vitest";

import {
  cleanExtractedUnit,
  coerceVisionIngredient,
  parseAmountFromUnknown,
  parseIngredientLine,
  refineExtractedIngredients,
} from "~/lib/refine-extracted-ingredients";

describe("refineExtractedIngredients", () => {
  it("splits comma-separated food lists into separate ingredients", () => {
    expect(
      refineExtractedIngredients([{ name: "beef, onion, chili powder", amount: 1, unit: "cup" }]),
    ).toEqual([
      { name: "beef", amount: null, unit: null },
      { name: "onion", amount: null, unit: null },
      { name: "chili powder", amount: null, unit: null },
    ]);
  });

  it("moves trailing prep into notes instead of splitting", () => {
    expect(
      refineExtractedIngredients([{ name: "garlic cloves, minced", amount: 3, unit: "clove" }]),
    ).toEqual([{ name: "garlic cloves", amount: 3, unit: "clove", notes: "minced" }]);
  });

  it("moves leading prep into notes", () => {
    expect(
      refineExtractedIngredients([{ name: "finely diced green chiles", amount: 1, unit: "can" }]),
    ).toEqual([{ name: "green chiles", amount: 1, unit: "can", notes: "finely diced" }]);
  });

  it("cleans bogus numeric units", () => {
    expect(cleanExtractedUnit("1")).toBeNull();
    expect(cleanExtractedUnit("4-ounce")).toBe("oz");
    expect(cleanExtractedUnit("tbsp")).toBe("tbsp");
  });

  it("parses free-text ingredient lines into structured fields", () => {
    expect(parseIngredientLine("1 tablespoon vegetable oil")).toEqual({
      name: "vegetable oil",
      amount: 1,
      unit: "tbsp",
    });
    expect(parseIngredientLine("1/4 teaspoon salt")).toEqual({
      name: "salt",
      amount: 0.25,
      unit: "tsp",
    });
    expect(parseIngredientLine("1 medium onion, finely diced")).toEqual({
      name: "medium onion",
      amount: 1,
      unit: null,
      notes: "finely diced",
    });
    expect(parseIngredientLine("3 garlic cloves, minced")).toEqual({
      name: "garlic",
      amount: 3,
      unit: "clove",
      notes: "minced",
    });
    expect(parseIngredientLine("1/4 cup shredded Monterey Jack, divided")).toEqual({
      name: "monterey jack",
      amount: 0.25,
      unit: "cup",
      notes: "divided; shredded",
    });
  });

  it("coerces vision JSON rows that put the full line in name", () => {
    expect(
      coerceVisionIngredient({
        name: "3 garlic cloves finely chopped",
        amount: null,
        unit: null,
      }),
    ).toEqual({
      name: "garlic",
      amount: 3,
      unit: "clove",
      notes: "finely chopped",
    });
    expect(
      coerceVisionIngredient({ name: "onion", amount: 1, unit: null, notes: "finely diced" }),
    ).toEqual({
      name: "onion",
      amount: 1,
      unit: null,
      notes: "finely diced",
    });
  });

  it("parses fractional string amounts from models", () => {
    expect(parseAmountFromUnknown("1/2")).toBe(0.5);
    expect(parseAmountFromUnknown("1 1/2")).toBe(1.5);
    expect(parseAmountFromUnknown("Serves 4–6")).toBe(4);
  });

  it("parses BBC Good Food JSON-LD style lines (no comma before prep)", () => {
    expect(parseIngredientLine("oil for cooking")).toEqual({
      name: "oil",
      amount: null,
      unit: null,
      notes: "for cooking",
    });
    expect(parseIngredientLine("3 garlic cloves finely chopped")).toEqual({
      name: "garlic",
      amount: 3,
      unit: "clove",
      notes: "finely chopped",
    });
    expect(parseIngredientLine("small piece of ginger peeled and finely chopped")).toEqual({
      name: "ginger",
      amount: null,
      unit: null,
      notes: "small piece; peeled and finely chopped",
    });
    expect(parseIngredientLine("400g can of chickpeas drained and rinsed")).toEqual({
      name: "chickpeas",
      amount: 1,
      unit: "can",
      notes: "400g; drained and rinsed",
    });
    expect(
      parseIngredientLine("½ bunch of coriander leaves picked, stalks finely chopped"),
    ).toEqual({
      name: "coriander",
      amount: 0.5,
      unit: "bunch",
      notes: "leaves picked, stalks finely chopped",
    });
    expect(parseIngredientLine("1 lime juiced")).toEqual({
      name: "lime",
      amount: 1,
      unit: null,
      notes: "juiced",
    });
    expect(parseIngredientLine("wholemeal pittas to serve")).toEqual({
      name: "wholemeal pittas",
      amount: null,
      unit: null,
      notes: "to serve",
    });
    expect(parseIngredientLine("handful of spinach")).toEqual({
      name: "spinach",
      amount: null,
      unit: "handful",
    });
  });
});

describe("parseIngredientLine metric units", () => {
  it("reads grams and millilitres with or without a space", () => {
    expect(parseIngredientLine("200g flour")).toEqual({ name: "flour", amount: 200, unit: "g" });
    expect(parseIngredientLine("200 g flour")).toEqual({ name: "flour", amount: 200, unit: "g" });
    expect(parseIngredientLine("300ml milk")).toMatchObject({
      name: "milk",
      amount: 300,
      unit: "ml",
    });
  });
});

describe("coerceVisionIngredient keeps the model's unit", () => {
  it.each([
    ["pinch", null, "chilli flakes"],
    ["sprig", 4, "rosemary"],
    ["slice", 2, "bread"],
    ["stick", 1, "butter"],
  ])("unit %s stays out of the name", (unit, amount, name) => {
    expect(coerceVisionIngredient({ name, amount, unit, notes: null })).toEqual({
      name,
      amount,
      unit,
      notes: undefined,
    });
  });

  it("reads the same units in a free-text line", () => {
    expect(parseIngredientLine("2 sprigs thyme")).toMatchObject({
      name: "thyme",
      amount: 2,
      unit: "sprig",
    });
  });
});

describe("ingredient lines from recipe sites", () => {
  it("reads a unit written with a full stop", () => {
    expect(parseIngredientLine("1 lb. ground turkey")).toEqual({
      name: "ground turkey",
      amount: 1,
      unit: "lb",
      notes: undefined,
    });
    expect(parseIngredientLine("2 tbsp. olive oil")).toMatchObject({
      name: "olive oil",
      amount: 2,
      unit: "tbsp",
    });
  });

  it("does not read the start of a word as a unit", () => {
    expect(parseIngredientLine("1 large egg")).toMatchObject({ name: "large egg", unit: null });
    expect(parseIngredientLine("2 garlic cloves")).toMatchObject({ name: "garlic", unit: "clove" });
  });

  it("moves an aside in brackets into notes", () => {
    expect(
      parseIngredientLine(
        "1 lb. ground turkey (I used 93/7 ground turkey – ground chicken also works)",
      ),
    ).toEqual({
      name: "ground turkey",
      amount: 1,
      unit: "lb",
      notes: "i used 93/7 ground turkey – ground chicken also works",
    });
    expect(parseIngredientLine("2 cloves garlic (minced)")).toEqual({
      name: "garlic",
      amount: 2,
      unit: "clove",
      notes: "minced",
    });
  });

  it("copes with a bracket that is never closed", () => {
    expect(parseIngredientLine("1 jar tomato sauce (like a marinara")).toMatchObject({
      name: "tomato sauce",
      unit: "jar",
      notes: "like a marinara",
    });
  });

  it("reads a can size in brackets before the unit", () => {
    expect(parseIngredientLine("1 (15-ounce) can kidney beans, drained and rinsed")).toEqual({
      name: "kidney beans",
      amount: 1,
      unit: "can",
      notes: "15-ounce; drained and rinsed",
    });
  });
});

describe("Boursin pasta bake lines (romylondonuk.com)", () => {
  it("reads a range as its first number and keeps the range in notes", () => {
    expect(parseIngredientLine("1-2 teaspoon olive oil (for greasing the baking dish)")).toEqual({
      name: "olive oil",
      amount: 1,
      unit: "tsp",
      notes: "1-2; for greasing the baking dish",
    });
    expect(parseIngredientLine("2 to 3 cloves garlic")).toMatchObject({
      name: "garlic",
      amount: 2,
      unit: "clove",
      notes: "2 to 3",
    });
  });

  it("splits salt and pepper into two ingredients", () => {
    const line = parseIngredientLine("salt and black pepper (to taste)");
    expect(refineExtractedIngredients(line ? [line] : [])).toEqual([
      { name: "salt", amount: null, unit: null, notes: "to taste" },
      { name: "black pepper", amount: null, unit: null, notes: "to taste" },
    ]);
  });

  it("keeps an ingredient with alternatives as one item", () => {
    expect(parseIngredientLine("fresh basil or fresh parsley")).toMatchObject({
      name: "fresh basil or fresh parsley",
    });
  });

  it("keeps a unit the model gave, even one the parser doesn't know", () => {
    expect(
      coerceVisionIngredient({
        name: "plant-based boursin cheese",
        amount: 1,
        unit: "block",
        notes: null,
      }),
    ).toEqual({ name: "plant-based boursin cheese", amount: 1, unit: "block", notes: undefined });
    expect(
      coerceVisionIngredient({
        name: "streaky bacon",
        amount: 6,
        unit: "rasher",
        notes: "chopped",
      }),
    ).toEqual({ name: "streaky bacon", amount: 6, unit: "rasher", notes: "chopped" });
  });
});

describe("pack units", () => {
  it.each([
    ["1 block plant-based Boursin cheese", "plant-based boursin cheese", 1, "block"],
    ["2 sheets puff pastry", "puff pastry", 2, "sheet"],
    ["6 rashers streaky bacon", "streaky bacon", 6, "rasher"],
    ["1 packet dried yeast", "dried yeast", 1, "packet"],
    ["1 bag spinach", "spinach", 1, "bag"],
    ["1 knob of butter", "butter", 1, "knob"],
    ["1 head garlic", "garlic", 1, "head"],
    ["2 stalks celery", "celery", 2, "stalk"],
  ])("%s", (line, name, amount, unit) => {
    expect(parseIngredientLine(line)).toMatchObject({ name, amount, unit });
  });

  it("doesn't read the start of a longer word as a unit", () => {
    expect(parseIngredientLine("2 heads-up peppers")).toMatchObject({ unit: null });
    expect(parseIngredientLine("1 blackberry")).toMatchObject({ name: "blackberry", unit: null });
    expect(parseIngredientLine("200 g packed brown sugar")).toMatchObject({
      name: "packed brown sugar",
      unit: "g",
    });
  });
});

describe("cookbook photo lines", () => {
  it("keeps the amount and a 'for …' note after a comma", () => {
    expect(
      coerceVisionIngredient({ name: "1 whole nutmeg, for grating", amount: 1, unit: null }),
    ).toEqual({ name: "whole nutmeg", amount: 1, unit: null, notes: "for grating" });
    expect(parseIngredientLine("1 lemon, to serve")).toMatchObject({
      name: "lemon",
      amount: 1,
      notes: "to serve",
    });
    expect(parseIngredientLine("50g butter, plus extra for greasing")).toMatchObject({
      name: "butter",
      amount: 50,
      unit: "g",
      notes: "plus extra for greasing",
    });
  });

  it("still splits a line that lists several foods", () => {
    expect(
      refineExtractedIngredients([{ name: "beef, onion, chili powder", amount: null, unit: null }]),
    ).toHaveLength(3);
  });

  it("reads a sized piece", () => {
    expect(parseIngredientLine("1cm piece of ginger")).toEqual({
      name: "ginger",
      amount: 1,
      unit: "piece",
      notes: "1cm",
    });
    expect(parseIngredientLine("220g piece of lean pork fillet")).toEqual({
      name: "lean pork fillet",
      amount: 220,
      unit: "g",
      notes: "in one piece",
    });
  });

  it("turns a size the model gave as the unit into one piece", () => {
    expect(
      coerceVisionIngredient({
        name: "fresh ginger",
        amount: 2,
        unit: "cm piece",
        notes: "grated",
      }),
    ).toEqual({ name: "fresh ginger", amount: 1, unit: "piece", notes: "2cm, grated" });
    expect(coerceVisionIngredient({ name: "ginger", amount: 1, unit: "inch" })).toEqual({
      name: "ginger",
      amount: 1,
      unit: "piece",
      notes: "1 inch",
    });
  });

  it("moves a size the model gave as the unit into the notes", () => {
    expect(coerceVisionIngredient({ name: "corn tortillas", amount: 8, unit: "small" })).toEqual({
      name: "corn tortillas",
      amount: 8,
      unit: null,
      notes: "small",
    });
  });

  it("takes the count from 'juice of 1' in the notes", () => {
    expect(
      coerceVisionIngredient({
        name: "lemon juice",
        amount: null,
        unit: null,
        notes: "juice of 1",
      }),
    ).toMatchObject({ name: "lemon juice", amount: 1 });
    expect(
      coerceVisionIngredient({ name: "lime", amount: null, unit: null, notes: "zest of 1/2" }),
    ).toMatchObject({ name: "lime", amount: 0.5 });
  });

  it("drops 'whole' as a unit", () => {
    expect(
      coerceVisionIngredient({ name: "lemon", amount: 1, unit: "whole", notes: "for squeezing" }),
    ).toMatchObject({ name: "lemon", amount: 1, unit: null, notes: "for squeezing" });
  });

  it("reads leaves as a unit", () => {
    expect(parseIngredientLine("8 leaves of fresh sage")).toEqual({
      name: "fresh sage",
      amount: 8,
      unit: "leaf",
      notes: undefined,
    });
    expect(
      coerceVisionIngredient({ name: "leaves of fresh sage", amount: 8, unit: null }),
    ).toMatchObject({ name: "fresh sage", amount: 8, unit: "leaf" });
    expect(parseIngredientLine("2 bay leaves")).toMatchObject({ name: "bay leaves", unit: null });
  });
});
