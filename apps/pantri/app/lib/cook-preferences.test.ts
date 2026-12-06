import { describe, expect, it } from "vitest";

import {
  COOK_INGREDIENT_TEXT_CLASS,
  COOK_STEP_TEXT_CLASS,
  isCookTextSize,
} from "./cook-preferences";

describe("cook-preferences", () => {
  it("validates text size values", () => {
    expect(isCookTextSize(0)).toBe(true);
    expect(isCookTextSize(2)).toBe(true);
    expect(isCookTextSize(3)).toBe(false);
    expect(isCookTextSize("1")).toBe(false);
  });

  it("maps sizes to text classes", () => {
    expect(COOK_STEP_TEXT_CLASS[0]).toBe("text-lg");
    expect(COOK_STEP_TEXT_CLASS[2]).toBe("text-2xl");
    expect(COOK_INGREDIENT_TEXT_CLASS[1]).toBe("text-lg");
  });
});
