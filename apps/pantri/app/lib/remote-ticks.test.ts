import { describe, expect, it } from "vitest";

import { remoteTicks, withHeldItems } from "./remote-ticks";

describe("remoteTicks", () => {
  const previousToBuy = new Map([
    ["eggs", "Dairy & Eggs"],
    ["milk", "Dairy & Eggs"],
    ["onion", "Produce"],
    ["bread", "Bakery"],
  ]);

  it("finds items someone else ticked", () => {
    expect(
      remoteTicks({
        previousToBuy,
        toBuy: new Set(["milk", "onion", "bread"]),
        ticked: new Set(["eggs"]),
        mine: new Set(),
      }),
    ).toEqual([{ name: "eggs", section: "Dairy & Eggs" }]);
  });

  it("skips my own ticks, moves and removals", () => {
    expect(
      remoteTicks({
        previousToBuy,
        // onion moved aisle and is still to buy; bread was removed from the menu.
        toBuy: new Set(["onion"]),
        ticked: new Set(["eggs", "milk"]),
        mine: new Set(["milk", "eggs"]),
      }),
    ).toEqual([]);
  });
});

describe("withHeldItems", () => {
  const item = (name: string) => ({ name });

  it("puts held rows back in name order, in aisle order", () => {
    expect(
      withHeldItems(
        [
          { section: "Produce", items: [item("carrot"), item("onion")] },
          { section: "Bakery", items: [item("bread")] },
        ],
        [
          { section: "Produce", item: item("leek") },
          { section: "Dairy & Eggs", item: item("eggs") },
        ],
      ),
    ).toEqual([
      { section: "Produce", items: [item("carrot"), item("leek"), item("onion")] },
      { section: "Dairy & Eggs", items: [item("eggs")] },
      { section: "Bakery", items: [item("bread")] },
    ]);
  });

  it("returns the sections as they are with nothing held", () => {
    const sections = [{ section: "Produce", items: [item("onion")] }];
    expect(withHeldItems(sections, [])).toBe(sections);
  });
});
