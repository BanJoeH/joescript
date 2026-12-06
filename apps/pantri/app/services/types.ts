import type { Database } from "~/lib/db.server";

export type PantriContext = {
  db: Database;
  userId: string;
  /** The browser that made this request (see `~/lib/device-id`), if it sent one. */
  deviceId?: string | null;
  pantryId: string;
  photosBucket: R2Bucket;
  recipeShares: KVNamespace;
};

export function newId() {
  return crypto.randomUUID();
}

export function touchFields() {
  return { updatedAt: new Date() };
}
