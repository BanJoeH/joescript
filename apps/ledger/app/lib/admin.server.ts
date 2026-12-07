import { isLedgerAdmin } from "~/lib/admin";
import { getLedgerEnv } from "~/lib/context.server";
import type { LedgerEnv } from "~/lib/env.server";
import { requireLedgerSession } from "~/lib/session.server";

export { isLedgerAdmin, LEDGER_ADMIN_EMAIL } from "~/lib/admin";

export async function requireLedgerAdmin(request: Request, env?: LedgerEnv) {
  const context = await requireLedgerSession(request, env ?? getLedgerEnv());

  if (!isLedgerAdmin(context.session.user.email)) {
    throw new Response("Not found", { status: 404 });
  }

  return context;
}
