import { describe, expect, it } from "vitest";

import { celebrationSeason, shouldCelebrateSortedComplete } from "./celebrate-sorted-complete";

describe("shouldCelebrateSortedComplete", () => {
  it("does not fire before the page is ready", () => {
    expect(shouldCelebrateSortedComplete(1, 0, false)).toBe(false);
  });

  it("does not fire on the first observation (no previous count)", () => {
    expect(shouldCelebrateSortedComplete(null, 0, true)).toBe(false);
    expect(shouldCelebrateSortedComplete(null, 3, true)).toBe(false);
  });

  it("fires only when remaining goes from positive to zero", () => {
    expect(shouldCelebrateSortedComplete(1, 0, true)).toBe(true);
    expect(shouldCelebrateSortedComplete(4, 0, true)).toBe(true);
  });

  it("does not fire when remaining stays positive or rises again", () => {
    expect(shouldCelebrateSortedComplete(2, 1, true)).toBe(false);
    expect(shouldCelebrateSortedComplete(0, 0, true)).toBe(false);
    expect(shouldCelebrateSortedComplete(0, 1, true)).toBe(false);
  });
});

describe("celebrationSeason", () => {
  const on = (month: number, day: number) => celebrationSeason(new Date(2026, month - 1, day));

  it("snows from December to Twelfth Night", () => {
    expect(on(12, 1)).toBe("winter");
    expect(on(12, 25)).toBe("winter");
    expect(on(1, 6)).toBe("winter");
    expect(on(1, 7)).toBeNull();
  });

  it("has hearts the week before Valentine's", () => {
    expect(on(2, 6)).toBeNull();
    expect(on(2, 7)).toBe("valentine");
    expect(on(2, 14)).toBe("valentine");
    expect(on(2, 15)).toBeNull();
  });

  it("has pumpkins the week before Halloween", () => {
    expect(on(10, 23)).toBeNull();
    expect(on(10, 31)).toBe("halloween");
  });

  it("uses the usual colours the rest of the year", () => {
    expect(on(6, 15)).toBeNull();
    expect(on(11, 30)).toBeNull();
  });
});
