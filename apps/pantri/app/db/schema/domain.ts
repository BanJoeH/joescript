import { sql } from "drizzle-orm";
import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { user } from "./auth";
import { createdAtColumn, deletedAtColumn, idColumn, updatedAtColumn } from "./columns";

export const pantries = sqliteTable(
  "pantries",
  {
    id: idColumn(),
    name: text("name").notNull(),
    revision: integer("revision").notNull().default(0),
    legacyFirebaseUid: text("legacy_firebase_uid"),
    /** When the Regulars were last reset for a new shop (docs/regulars.md). */
    regularsFreshStartAt: integer("regulars_fresh_start_at", { mode: "timestamp_ms" }),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
    deletedAt: deletedAtColumn(),
  },
  (table) => [uniqueIndex("pantries_legacy_firebase_uid_unique").on(table.legacyFirebaseUid)],
);

export const pantryMembers = sqliteTable(
  "pantry_members",
  {
    id: idColumn(),
    pantryId: text("pantry_id")
      .notNull()
      .references(() => pantries.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    email: text("email"),
    createdAt: createdAtColumn(),
    updatedAt: updatedAtColumn(),
    deletedAt: deletedAtColumn(),
  },
  (table) => [
    uniqueIndex("pantry_members_pantry_user_unique")
      .on(table.pantryId, table.userId)
      .where(sql`${table.userId} is not null`),
    uniqueIndex("pantry_members_pantry_email_unique")
      .on(table.pantryId, table.email)
      .where(sql`${table.email} is not null`),
  ],
);

export const userPreferences = sqliteTable("user_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  favoritePantryId: text("favorite_pantry_id").references(() => pantries.id, {
    onDelete: "set null",
  }),
  updatedAt: updatedAtColumn(),
});

/**
 * Per-user, per-UTC-day AI usage for recipe imports. `units` is weighted by
 * cost (one per photo, one per AI-structured link) and capped in ai-quota.server.
 */
export const aiUsageDaily = sqliteTable(
  "ai_usage_daily",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    units: integer("units").notNull().default(0),
    updatedAt: updatedAtColumn(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
);
