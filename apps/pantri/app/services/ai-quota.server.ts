import { and, eq, sql } from "drizzle-orm";

import { aiUsageDaily } from "~/db/schema";
import type { Database } from "~/lib/db.server";

/**
 * Daily AI budget per user, in units: each photo in a photo import costs one,
 * and a link import costs one only when it falls back to AI (JSON-LD is free).
 * 40 covers five full 8-photo imports a day.
 */
export const DAILY_AI_UNITS = 40;

export class AiQuotaError extends Error {
  constructor() {
    super("You've hit today's limit for AI recipe imports. Try again tomorrow.");
    this.name = "AiQuotaError";
  }
}

export function utcDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Atomically reserve `cost` units for today, or throw `AiQuotaError` without
 * charging anything. The conditional upsert keeps concurrent requests from
 * both slipping under the cap.
 */
export async function consumeAiUnits(
  db: Database,
  userId: string,
  cost: number,
  options: { limit?: number; now?: Date } = {},
): Promise<number> {
  const limit = options.limit ?? DAILY_AI_UNITS;
  const units = Math.max(1, Math.ceil(cost));

  if (units > limit) {
    throw new AiQuotaError();
  }

  const rows = await db
    .insert(aiUsageDaily)
    .values({ userId, day: utcDay(options.now), units })
    .onConflictDoUpdate({
      target: [aiUsageDaily.userId, aiUsageDaily.day],
      set: { units: sql`${aiUsageDaily.units} + ${units}`, updatedAt: new Date() },
      setWhere: sql`${aiUsageDaily.units} + ${units} <= ${limit}`,
    })
    .returning({ units: aiUsageDaily.units });

  const used = rows[0]?.units;
  if (used === undefined) {
    throw new AiQuotaError();
  }

  return used;
}

export async function getAiUnitsUsed(db: Database, userId: string, now?: Date): Promise<number> {
  const [row] = await db
    .select({ units: aiUsageDaily.units })
    .from(aiUsageDaily)
    .where(and(eq(aiUsageDaily.userId, userId), eq(aiUsageDaily.day, utcDay(now))))
    .limit(1);

  return row?.units ?? 0;
}
