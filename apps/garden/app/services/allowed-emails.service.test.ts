import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeEach, describe, expect, it } from "vitest";

import * as schema from "~/db/schema";
import type { Database } from "~/lib/db.server";
import { createAllowedEmailsService } from "~/services/allowed-emails.service";

let db: Database;

async function addUserWithSession(id: string, email: string) {
  await db.insert(schema.user).values({ id, name: id, email, emailVerified: true });
  await db.insert(schema.session).values({
    id: `${id}-session`,
    token: `${id}-token`,
    userId: id,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
}

async function sessionCount(userId: string) {
  const rows = await db.select().from(schema.session).where(eq(schema.session.userId, userId));
  return rows.length;
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  const local = drizzle({ client, schema });
  await migrate(local, { migrationsFolder: "./drizzle" });
  db = local as unknown as Database;
});

describe("allowed emails remove", () => {
  it("signs the removed user out but leaves other users signed in", async () => {
    const service = createAllowedEmailsService({ db });
    await service.add({ email: "gone@example.com" });
    await service.add({ email: "stays@example.com" });
    const removed = (await service.list()).find((entry) => entry.email === "gone@example.com");
    if (!removed) throw new Error("seed failed");
    await addUserWithSession("gone", "Gone@Example.com");
    await addUserWithSession("stays", "stays@example.com");

    expect(await service.remove(removed.id)).toBe(true);

    expect(await sessionCount("gone")).toBe(0);
    expect(await sessionCount("stays")).toBe(1);
  });
});
