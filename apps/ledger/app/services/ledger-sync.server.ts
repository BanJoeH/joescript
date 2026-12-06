import { loadLedgerKeys } from "~/lib/crypto.server";
import { createDb } from "~/lib/db.server";
import type { LedgerEnv } from "~/lib/env.server";
import {
  createSheetsReader,
  parseServiceAccount,
  type SheetsReader,
} from "~/lib/google-sheets.server";
import { SafeError } from "~/lib/redact";
import { runSync, type SyncMode, type SyncTrigger } from "~/services/sync.service";

function readerFor(env: LedgerEnv): SheetsReader {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return {
      batchGet: async () => {
        throw new SafeError("GOOGLE_SERVICE_ACCOUNT_JSON is not set.");
      },
    };
  }
  return createSheetsReader(parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON));
}

/** Service account email to share the sheet with, shown on the Sync page. Not secret. */
export function serviceAccountEmail(env: LedgerEnv) {
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) return null;
  try {
    return parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON).clientEmail;
  } catch {
    return null;
  }
}

export async function runLedgerSync(
  env: LedgerEnv,
  options: { trigger: SyncTrigger; mode: SyncMode; triggeredBy?: string },
) {
  return runSync({
    db: createDb(env),
    keys: await loadLedgerKeys(env.LEDGER_ENCRYPTION_KEY),
    reader: readerFor(env),
    seedSpreadsheetId: env.MONZO_SHEET_ID,
    ...options,
  });
}
