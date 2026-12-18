import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it } from "vitest";

import * as schema from "~/db/schema";
import type { Database } from "~/lib/db.server";
import {
  AiQuotaError,
  consumeAiUnits,
  DAILY_AI_UNITS,
  getAiUnitsUsed,
  refundAiUnits,
  utcDay,
} from "~/services/ai-quota.server";

const USER_ID = "user-1";
const DAY_1 = new Date("2026-12-05T10:00:00Z");
const DAY_2 = new Date("2026-12-06T00:00:01Z");

let db: Database;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  const local = drizzle({ client, schema });
  await migrate(local, { migrationsFolder: "./drizzle" });
  await local.insert(schema.user).values({
    id: USER_ID,
    name: "Test",
    email: "test@example.com",
    emailVerified: true,
  });
  db = local as unknown as Database;
});

describe("utcDay", () => {
  it("buckets by UTC date", () => {
    expect(utcDay(new Date("2026-12-05T23:59:59Z"))).toBe("2026-12-05");
    expect(utcDay(new Date("2026-12-06T00:00:00Z"))).toBe("2026-12-06");
  });
});

describe("consumeAiUnits", () => {
  it("accumulates units for the day", async () => {
    expect(await consumeAiUnits(db, USER_ID, 3, { now: DAY_1 })).toBe(3);
    expect(await consumeAiUnits(db, USER_ID, 1, { now: DAY_1 })).toBe(4);
    expect(await getAiUnitsUsed(db, USER_ID, DAY_1)).toBe(4);
  });

  it("allows reaching the cap exactly, then refuses without charging", async () => {
    await consumeAiUnits(db, USER_ID, 8, { now: DAY_1, limit: 10 });
    expect(await consumeAiUnits(db, USER_ID, 2, { now: DAY_1, limit: 10 })).toBe(10);

    await expect(consumeAiUnits(db, USER_ID, 1, { now: DAY_1, limit: 10 })).rejects.toBeInstanceOf(
      AiQuotaError,
    );
    expect(await getAiUnitsUsed(db, USER_ID, DAY_1)).toBe(10);
  });

  it("refuses a request that would overshoot even if some budget remains", async () => {
    await consumeAiUnits(db, USER_ID, 7, { now: DAY_1, limit: 10 });
    await expect(consumeAiUnits(db, USER_ID, 4, { now: DAY_1, limit: 10 })).rejects.toBeInstanceOf(
      AiQuotaError,
    );
    expect(await getAiUnitsUsed(db, USER_ID, DAY_1)).toBe(7);
  });

  it("refuses a single request larger than the cap", async () => {
    await expect(consumeAiUnits(db, USER_ID, 11, { now: DAY_1, limit: 10 })).rejects.toBeInstanceOf(
      AiQuotaError,
    );
    expect(await getAiUnitsUsed(db, USER_ID, DAY_1)).toBe(0);
  });

  it("resets on the next UTC day", async () => {
    await consumeAiUnits(db, USER_ID, DAILY_AI_UNITS, { now: DAY_1 });
    await expect(consumeAiUnits(db, USER_ID, 1, { now: DAY_1 })).rejects.toBeInstanceOf(
      AiQuotaError,
    );
    expect(await consumeAiUnits(db, USER_ID, 1, { now: DAY_2 })).toBe(1);
  });

  it("never lets concurrent requests exceed the cap", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 15 }, () => consumeAiUnits(db, USER_ID, 1, { now: DAY_1, limit: 10 })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(10);
    expect(await getAiUnitsUsed(db, USER_ID, DAY_1)).toBe(10);
  });
});

describe("refundAiUnits", () => {
  it("gives units back to the day that paid, never below zero", async () => {
    await consumeAiUnits(db, USER_ID, 2, { now: DAY_1 });
    await consumeAiUnits(db, USER_ID, 1, { now: DAY_2 });

    // Charged on day 1, refunded after midnight: day 1 gets it back.
    await refundAiUnits(db, USER_ID, 1, { now: DAY_1 });
    expect(await getAiUnitsUsed(db, USER_ID, DAY_1)).toBe(1);
    expect(await getAiUnitsUsed(db, USER_ID, DAY_2)).toBe(1);

    await refundAiUnits(db, USER_ID, 5, { now: DAY_1 });
    expect(await getAiUnitsUsed(db, USER_ID, DAY_1)).toBe(0);
  });
});
