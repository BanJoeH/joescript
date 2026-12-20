import { afterEach, describe, expect, it } from "vitest";

import { applyOutboxToSnapshot } from "~/lib/offline/apply-outbox";
import { mergeServerSnapshotWithLocal } from "~/lib/offline/merge-server-snapshot";
import {
  rememberFoldedPurchasedProtection,
  resetPurchasedProtectionForTests,
} from "~/lib/offline/purchased-protection";
import type { OutboxEntry, ShoppingSnapshot } from "~/lib/offline/types";
import type { Regular } from "~/lib/regulars";

const MILK: Regular = {
  id: "milk",
  name: "Milk",
  frequency: "every",
  status: "needed",
  lastBoughtAt: null,
};
const BIN_BAGS: Regular = {
  id: "bags",
  name: "Bin bags",
  frequency: "sometimes",
  status: "maybe",
  lastBoughtAt: 100,
};

function snap(overrides: Partial<ShoppingSnapshot> = {}): ShoppingSnapshot {
  return {
    pantryId: "p1",
    updatedAt: 1,
    shoppingRecipes: [],
    oddBits: [],
    categoryOverrides: {},
    regulars: [MILK, BIN_BAGS],
    regularsFreshStartAt: null,
    ...overrides,
  };
}

let nextId = 0;
function entry(fields: Record<string, string>, createdAt = 1_000): OutboxEntry {
  nextId += 1;
  return {
    id: `e${nextId}`,
    pantryId: "p1",
    createdAt,
    actionPath: fields.intent === "toggle" ? "/p1/shopping/sorted" : "/p1/shopping",
    fields,
    status: "pending",
  };
}

afterEach(() => {
  resetPurchasedProtectionForTests();
});

describe("applyOutboxToSnapshot with Regulars", () => {
  it("fills in Regulars on a snapshot saved before they existed", () => {
    const old = { ...snap() } as Partial<ShoppingSnapshot>;
    delete old.regulars;
    delete old.regularsFreshStartAt;
    const applied = applyOutboxToSnapshot(old as ShoppingSnapshot, []);
    expect(applied.regulars).toEqual([]);
    expect(applied.regularsFreshStartAt).toBeNull();
  });

  it("adds, changes and removes regulars as the server would", () => {
    const applied = applyOutboxToSnapshot(snap(), [
      entry({ intent: "add-regular", id: "bread", name: "Bread", frequency: "every" }),
      entry({ intent: "set-regular-status", id: "milk", status: "skipped" }),
      entry({ intent: "set-regular-frequency", id: "bread", frequency: "sometimes" }),
      entry({ intent: "remove-regular", id: "bags" }),
    ]);
    expect(
      applied.regulars.map(({ id, status, frequency }) => ({ id, status, frequency })),
    ).toEqual([
      { id: "milk", status: "skipped", frequency: "every" },
      // Not decided yet this shop, so it moves to now-and-then's start: a maybe. That's
      // what marking the monthly items after copying them from Usual suspects wants.
      { id: "bread", status: "maybe", frequency: "sometimes" },
    ]);
  });

  it("ticks a needed regular bought from the in-shop tick, and records when", () => {
    const applied = applyOutboxToSnapshot(snap(), [
      entry({ intent: "toggle", name: "milk", purchased: "true" }, 5_000),
    ]);
    expect(applied.regulars[0]).toMatchObject({ status: "bought", lastBoughtAt: 5_000 });
  });

  it("starts fresh at the time it was pressed, and Undo puts things back", () => {
    const before = snap({
      regulars: [
        { ...MILK, status: "bought" },
        { ...BIN_BAGS, status: "needed" },
      ],
      regularsFreshStartAt: 200,
    });
    const fresh = applyOutboxToSnapshot(before, [
      entry({ intent: "regulars-fresh-start", at: "9000" }),
    ]);
    expect(fresh.regulars.map((item) => item.status)).toEqual(["needed", "maybe"]);
    expect(fresh.regularsFreshStartAt).toBe(9_000);

    const undone = applyOutboxToSnapshot(fresh, [
      entry({
        intent: "restore-regulars",
        statuses: JSON.stringify({ milk: "bought", bags: "needed" }),
        freshStartAt: "200",
      }),
    ]);
    expect(undone.regulars.map((item) => item.status)).toEqual(["bought", "needed"]);
    expect(undone.regularsFreshStartAt).toBe(200);
  });

  it("puts bought regulars back to needed on Untick all", () => {
    const applied = applyOutboxToSnapshot(snap({ regulars: [{ ...MILK, status: "bought" }] }), [
      entry({ intent: "clear-all-purchased" }),
    ]);
    expect(applied.regulars[0]?.status).toBe("needed");
  });
});

describe("mergeServerSnapshotWithLocal with Regulars", () => {
  it("takes another phone's changes from the server", () => {
    const server = snap({ regulars: [{ ...MILK, status: "skipped" }, BIN_BAGS] });
    const { merged } = mergeServerSnapshotWithLocal("p1", server, snap());
    expect(merged.regulars[0]?.status).toBe("skipped");
  });

  it("keeps this phone's queued change over a server copy that doesn't have it yet", () => {
    const local = snap({ regulars: [{ ...MILK, status: "bought" }, BIN_BAGS] });
    const { merged } = mergeServerSnapshotWithLocal("p1", snap(), local, {
      pendingOutbox: [entry({ intent: "set-regular-status", id: "milk", status: "bought" })],
    });
    expect(merged.regulars[0]?.status).toBe("bought");
  });

  it("keeps a just-added regular, and doesn't bring back a just-removed one", () => {
    const bread: Regular = { ...MILK, id: "bread", name: "Bread" };
    rememberFoldedPurchasedProtection(entry({ intent: "add-regular", id: "bread", name: "Bread" }));
    rememberFoldedPurchasedProtection(entry({ intent: "remove-regular", id: "bags" }));
    const local = snap({ regulars: [MILK, bread] });
    const { merged } = mergeServerSnapshotWithLocal("p1", snap(), local);
    expect(merged.regulars.map((item) => item.id)).toEqual(["milk", "bread"]);
  });

  it("keeps this phone's Start fresh while the server catches up", () => {
    const local = snap({ regularsFreshStartAt: 9_000 });
    const { merged } = mergeServerSnapshotWithLocal("p1", snap(), local, {
      pendingOutbox: [entry({ intent: "regulars-fresh-start", at: "9000" })],
    });
    expect(merged.regularsFreshStartAt).toBe(9_000);
  });
});
