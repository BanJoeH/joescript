import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { getLedgerEnv } from "~/lib/context.server";
import { requireLedgerSession } from "~/lib/session.server";

import type { Route } from "./+types/home";

export async function loader({ request }: Route.LoaderArgs) {
  await requireLedgerSession(request, getLedgerEnv());
  return null;
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Dashboard · Ledger" }];
}

export default function Dashboard() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Household spending across Monzo accounts.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>No transactions yet</CardTitle>
          <CardDescription>Spending appears here once the Monzo sheet has synced.</CardDescription>
        </CardHeader>
        <CardContent />
      </Card>
    </div>
  );
}
