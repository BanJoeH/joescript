import { describe, expect, it } from "vitest";

import { capitalizeFirst } from "./display-case";

describe("capitalizeFirst", () => {
  it("capitalises only the first letter", () => {
    expect(capitalizeFirst("chili mac")).toBe("Chili mac");
    expect(capitalizeFirst("cauliflower mac n cheese (30 minute meals)")).toBe(
      "Cauliflower mac n cheese (30 minute meals)",
    );
  });

  it("leaves names that are already capitalised or start with a number", () => {
    expect(capitalizeFirst("Chorizo & Spinach Rice")).toBe("Chorizo & Spinach Rice");
    expect(capitalizeFirst("4 cloves garlic")).toBe("4 cloves garlic");
    expect(capitalizeFirst("")).toBe("");
  });

  it("handles accented letters", () => {
    expect(capitalizeFirst("éclairs")).toBe("Éclairs");
  });
});
