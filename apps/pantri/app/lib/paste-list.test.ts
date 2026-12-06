import { describe, expect, it } from "vitest";

import { ingredientsFromPaste, pastedLines, stepsFromPaste } from "./paste-list";

describe("pastedLines", () => {
  it("drops blank lines and list markers", () => {
    expect(pastedLines("- 2 eggs\n\n• milk\n1. flour\n2) sugar\n* butter")).toEqual([
      "2 eggs",
      "milk",
      "flour",
      "sugar",
      "butter",
    ]);
  });

  it("keeps a leading quantity that isn't a list number", () => {
    expect(pastedLines("2 eggs\n3 onions")).toEqual(["2 eggs", "3 onions"]);
  });
});

describe("ingredientsFromPaste", () => {
  it("reads quantities, units and notes from each line", () => {
    expect(
      ingredientsFromPaste("200g flour\n2 eggs\n1 tbsp olive oil\n1 onion, finely chopped"),
    ).toEqual([
      { name: "flour", amount: 200, unit: "g" },
      { name: "eggs", amount: 2, unit: null },
      { name: "olive oil", amount: 1, unit: "tbsp" },
      { name: "onion", amount: 1, unit: null, notes: "finely chopped" },
    ]);
  });

  it("skips headings and keeps lines without a quantity", () => {
    expect(ingredientsFromPaste("For the sauce:\n- salt\n- pepper")).toEqual([
      { name: "salt", amount: null, unit: null },
      { name: "pepper", amount: null, unit: null },
    ]);
  });

  it("leaves a single line to paste as normal", () => {
    expect(ingredientsFromPaste("200g flour")).toBeNull();
    expect(ingredientsFromPaste("200g flour\n\n")).toBeNull();
  });
});

describe("stepsFromPaste", () => {
  it("makes a step of each line", () => {
    expect(stepsFromPaste("1. Heat the oil.\n2. Fry the onion.\n3. Add the rice.")).toEqual([
      "Heat the oil.",
      "Fry the onion.",
      "Add the rice.",
    ]);
  });

  it("uses blank lines between steps when a step wraps", () => {
    expect(
      stepsFromPaste("Step 1: Heat the oil\nin a large pan.\n\nStep 2: Fry the onion."),
    ).toEqual(["Heat the oil in a large pan.", "Fry the onion."]);
  });

  it("leaves a single step to paste as normal", () => {
    expect(stepsFromPaste("Heat the oil in a large pan.")).toBeNull();
  });
});
