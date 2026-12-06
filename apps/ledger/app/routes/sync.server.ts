import { redirect } from "react-router";

import { requireLedgerAdmin } from "~/lib/admin.server";
import { getLedgerEnv } from "~/lib/context.server";
import { loadLedgerKeys } from "~/lib/crypto.server";
import { getString } from "~/lib/forms.server";
import { runLedgerSync, serviceAccountEmail } from "~/services/ledger-sync.server";
import { createSyncStatusService } from "~/services/sync-status.service";

import type { Route } from "./+types/sync";

export async function loader({ request }: Route.LoaderArgs) {
  const env = getLedgerEnv();
  const { db } = await requireLedgerAdmin(request, env);
  const status = createSyncStatusService(db);
  const keys = await loadLedgerKeys(env.LEDGER_ENCRYPTION_KEY);

  const runs = await status.recentRuns();
  const sources = await status.sources();
  const counts = await status.storedCounts(keys.keyId);

  return {
    runs,
    sources,
    counts,
    serviceAccountEmail: serviceAccountEmail(env),
    sheetConfigured: Boolean(env.MONZO_SHEET_ID) || sources.length > 0,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const env = getLedgerEnv();
  const { session } = await requireLedgerAdmin(request, env);
  const formData = await request.formData();
  const intent = getString(formData, "intent");
  if (intent !== "sync" && intent !== "full") {
    return { error: "Unknown action." };
  }

  const outcome = await runLedgerSync(env, {
    trigger: "manual",
    mode: intent === "full" ? "full" : "incremental",
    triggeredBy: session.user.email,
  });
  if (outcome.status === "busy") {
    return { error: "A sync is already running. Try again in a few minutes." };
  }
  throw redirect("/sync");
}
