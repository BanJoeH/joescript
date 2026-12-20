import { describe, expect, it } from "vitest";

import {
  boughtToday,
  freshStart,
  lastBoughtLabel,
  maybeRegularsToShow,
  newRegularNames,
  type Regular,
  regularShoppingLines,
  setRegularsPurchasedByName,
  shouldNudgeFreshStart,
  statusForNeed,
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
  it("moves an undecided item to the new kind's starting state", () => {
    expect(withFrequency(regular(), "sometimes").status).toBe("maybe");
    expect(
      withFrequency(regular({ frequency: "sometimes", status: "maybe" }), "every").status,
    ).toBe("needed");
  });

  it("keeps a decision already made this shop", () => {
    expect(withFrequency(regular({ status: "skipped" }), "sometimes").status).toBe("skipped");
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

describe("statusForNeed", () => {
  it("skips an item when Need is unticked, whatever its kind", () => {
    expect(statusForNeed(regular(), false)).toBe("skipped");
    expect(statusForNeed(regular({ frequency: "sometimes", status: "maybe" }), false)).toBe(
      "skipped",
    );
  });

  it("puts an item on the list when Need is ticked, keeping one already bought", () => {
    expect(statusForNeed(regular({ status: "skipped" }), true)).toBe("needed");
    expect(statusForNeed(regular({ status: "bought" }), true)).toBe("bought");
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

describe("Start fresh nudge", () => {
  const bought = [regular({ status: "bought", lastBoughtAt: NOW - 5 * DAY })];

  it("nudges when Start fresh was a while ago and something is still marked bought", () => {
    expect(shouldNudgeFreshStart(bought, NOW - 4 * DAY, NOW)).toBe(true);
    expect(shouldNudgeFreshStart(bought, null, NOW)).toBe(true);
  });

  it("doesn't nudge soon after Start fresh, or with nothing bought", () => {
    expect(shouldNudgeFreshStart(bought, NOW - DAY, NOW)).toBe(false);
    expect(shouldNudgeFreshStart([regular()], NOW - 10 * DAY, NOW)).toBe(false);
  });

  it("doesn't nudge mid-shop, when the ticks are today's", () => {
    const today = [regular({ status: "bought", lastBoughtAt: NOW - 60_000 })];
    expect(shouldNudgeFreshStart(today, null, NOW)).toBe(false);
  });
});

describe("boughtToday", () => {
  it("is true only for a regular still marked bought since midnight", () => {
    const morning = new Date(2026, 11, 20, 9, 0).getTime();
    expect(boughtToday([regular({ status: "bought", lastBoughtAt: morning })], NOW)).toBe(true);
    expect(boughtToday([regular({ status: "bought", lastBoughtAt: NOW - DAY })], NOW)).toBe(false);
    expect(boughtToday([regular({ status: "needed", lastBoughtAt: morning })], NOW)).toBe(false);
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

describe("maybeRegularsToShow", () => {
  it("shows maybe items once each, not ones already on the list another way", () => {
    const items = [
      regular({ id: "a", name: "Bin bags", frequency: "sometimes", status: "maybe" }),
      regular({ id: "b", name: "Foil", frequency: "sometimes", status: "maybe" }),
      regular({ id: "c", name: "Milk" }),
    ];
    expect(maybeRegularsToShow(items, new Set(["foil"])).map((item) => item.id)).toEqual(["a"]);
  });
});
