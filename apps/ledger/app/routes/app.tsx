import { Outlet } from "react-router";

import { AppShell } from "~/components/app-shell";
import { isLedgerAdmin } from "~/lib/admin";
import { getLedgerEnv } from "~/lib/context.server";
import { describeSync } from "~/lib/dates";
import { requireLedgerSession } from "~/lib/session.server";
import { createSyncStatusService } from "~/services/sync-status.service";

import type { Route } from "./+types/app";

export async function loader({ request }: Route.LoaderArgs) {
  const { session, db } = await requireLedgerSession(request, getLedgerEnv());
  const lastSync = await createSyncStatusService(db).lastSuccessfulSync();
  return {
    user: { name: session.user.name, email: session.user.email },
    // Worded on the server, so "today" is the same on both sides of hydration.
    sync: { ...describeSync(lastSync, new Date()), canOpen: isLedgerAdmin(session.user.email) },
  };
}

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  return (
    <AppShell sync={loaderData.sync} user={loaderData.user}>
      <Outlet />
    </AppShell>
  );
}
