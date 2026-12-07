import { describe, expect, it } from "vitest";

import { describeSync } from "~/lib/dates";

describe("describeSync", () => {
  const now = new Date("2026-07-06T10:00:00Z"); // 11:00 in London (BST)

  it("says today or yesterday in UK time, with the time", () => {
    expect(describeSync(new Date("2026-07-06T03:17:00Z"), now)).toEqual({
      label: "Synced today, 04:17",
      stale: false,
    });
    expect(describeSync(new Date("2026-07-05T12:00:00Z"), now)).toEqual({
      label: "Synced yesterday, 13:00",
      stale: false,
    });
  });

  it("uses the UK day, not UTC, near midnight", () => {
    // 23:30 UTC on the 5th is 00:30 on the 6th in London.
    expect(describeSync(new Date("2026-07-05T23:30:00Z"), now).label).toBe("Synced today, 00:30");
  });

  it("flags a sync over 26 hours old: a daily run was missed", () => {
    expect(describeSync(new Date("2026-07-05T03:17:00Z"), now).stale).toBe(true);
    expect(describeSync(new Date("2026-07-03T03:17:00Z"), now)).toEqual({
      label: "Synced 3 Jul",
      stale: true,
    });
    expect(describeSync(null, now)).toEqual({ label: "Not synced yet", stale: true });
  });
});
