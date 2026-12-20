import { describe, expect, it } from "vitest";

import {
  freshStart,
  lastBoughtLabel,
  newRegularNames,
  type Regular,
  regularShoppingLines,
  setRegularsPurchasedByName,
  withFrequency,
  withStatus,
} from "~/lib/regulars";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 20, 15, 0).getTime();

function regular(overrides: Partial<Regular> = {}): Regular {
  return {
    id: "r1",
    name: "Milk",
    frequency: "every",
    status: "needed",
    lastBoughtAt: null,
    ...overrides,
  };
}

describe("freshStart", () => {
  it("puts every-shop items back to needed and now-and-then items to maybe", () => {
    const items = freshStart([
      regular({ id: "a", status: "bought", lastBoughtAt: NOW }),
      regular({ id: "b", status: "skipped" }),
      regular({ id: "c", frequency: "sometimes", status: "bought", lastBoughtAt: NOW }),
      regular({ id: "d", frequency: "sometimes", status: "skipped" }),
    ]);
    expect(items.map((item) => item.status)).toEqual(["needed", "needed", "maybe", "maybe"]);
    expect(items[0]?.lastBoughtAt).toBe(NOW);
  });
});

describe("withStatus", () => {
  it("records when an item is bought", () => {
    expect(withStatus(regular(), "bought", NOW).lastBoughtAt).toBe(NOW);
  });

  it("keeps the last bought time when an item stops being bought", () => {
    const item = regular({ status: "bought", lastBoughtAt: NOW - DAY });
    expect(withStatus(item, "needed", NOW).lastBoughtAt).toBe(NOW - DAY);
  });
});

describe("withFrequency", () => {
  it("moves an item to the new list's starting place", () => {
    expect(withFrequency(regular(), "sometimes").status).toBe("maybe");
    expect(
      withFrequency(regular({ frequency: "sometimes", status: "maybe" }), "every").status,
    ).toBe("needed");
    // Added from the shelf this shop, then moved to Regulars: still on the list.
    expect(withFrequency(regular({ frequency: "sometimes" }), "every").status).toBe("needed");
  });

  it("keeps an item ticked off", () => {
    expect(withFrequency(regular({ status: "bought" }), "sometimes").status).toBe("bought");
  });
});

describe("regularShoppingLines", () => {
  it("lists needed and bought items, with no amount", () => {
    const lines = regularShoppingLines([
      regular({ id: "a", name: "Milk" }),
      regular({ id: "b", name: "Bread", status: "bought" }),
      regular({ id: "c", name: "Foil", status: "skipped" }),
      regular({ id: "d", name: "Bin bags", frequency: "sometimes", status: "maybe" }),
    ]);
    expect(lines).toEqual([
      { name: "Milk", amount: null, unit: null, purchased: false, source: "Regulars" },
      { name: "Bread", amount: null, unit: null, purchased: true, source: "Regulars" },
    ]);
  });
});

describe("setRegularsPurchasedByName", () => {
  it("ticks a needed regular of the same name as bought, and unticks it", () => {
    const [bought] = setRegularsPurchasedByName([regular({ name: "milk" })], "Milk", true, NOW);
    expect(bought).toMatchObject({ status: "bought", lastBoughtAt: NOW });
    const [needed] = setRegularsPurchasedByName([bought as Regular], "Milk", false, NOW);
    expect(needed?.status).toBe("needed");
  });

  it("leaves maybe and skipped regulars alone when a recipe's item of the same name is ticked", () => {
    const items = [
      regular({ id: "a", status: "skipped" }),
      regular({ id: "b", frequency: "sometimes", status: "maybe" }),
    ];
    expect(setRegularsPurchasedByName(items, "Milk", true, NOW)).toEqual(items);
  });
});

describe("newRegularNames", () => {
  it("skips blanks, repeats and names already on the list", () => {
    expect(newRegularNames(["Milk", " ", "Bread", "bread", "Eggs"], [{ name: "eggs" }])).toEqual([
      "Milk",
      "Bread",
    ]);
  });
});

describe("lastBoughtLabel", () => {
  it("says roughly when, in days, weeks or months", () => {
    expect(lastBoughtLabel(null, NOW)).toBe("never bought");
    expect(lastBoughtLabel(NOW - 60_000, NOW)).toBe("bought today");
    expect(lastBoughtLabel(NOW - DAY, NOW)).toBe("bought yesterday");
    expect(lastBoughtLabel(NOW - 3 * DAY, NOW)).toBe("bought 3 days ago");
    expect(lastBoughtLabel(NOW - 35 * DAY, NOW)).toBe("bought 5 weeks ago");
    expect(lastBoughtLabel(NOW - 90 * DAY, NOW)).toBe("bought 3 months ago");
  });
});
