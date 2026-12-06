import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { getLedgerEnv } from "~/lib/context.server";
import { formatDateTime } from "~/lib/dates";
import { requireLedgerSession } from "~/lib/session.server";
import { createSyncStatusService } from "~/services/sync-status.service";

import type { Route } from "./+types/home";

export async function loader({ request }: Route.LoaderArgs) {
  const { db } = await requireLedgerSession(request, getLedgerEnv());
  return { lastSync: await createSyncStatusService(db).lastSuccessfulSync() };
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Dashboard · Ledger" }];
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { lastSync } = loaderData;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          {lastSync ? `Last synced ${formatDateTime(lastSync)}` : "Not synced yet"}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Coming next</CardTitle>
          <CardDescription>Spending charts arrive in the next milestone.</CardDescription>
        </CardHeader>
        <CardContent />
      </Card>
    </div>
  );
}
