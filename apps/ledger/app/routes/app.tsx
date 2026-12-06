import { Outlet } from "react-router";

import { AppShell } from "~/components/app-shell";
import { getLedgerEnv } from "~/lib/context.server";
import { requireLedgerSession } from "~/lib/session.server";

import type { Route } from "./+types/app";

export async function loader({ request }: Route.LoaderArgs) {
  await requireLedgerSession(request, getLedgerEnv());
  return null;
}

export default function AppLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
