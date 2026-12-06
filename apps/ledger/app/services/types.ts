import type { Database } from "~/lib/db.server";

export type LedgerContext = {
  db: Database;
  userId: string;
};

export function newId() {
  return crypto.randomUUID();
}
