import { Outlet } from "react-router";

import { AppShell } from "~/components/app-shell";
import { getLedgerEnv } from "~/lib/context.server";
import { requireLedgerSession } from "~/lib/session.server";

import type { Route } from "./+types/app";

export async function loader({ request }: Route.LoaderArgs) {
  const { session } = await requireLedgerSession(request, getLedgerEnv());
  return { user: { name: session.user.name, email: session.user.email } };
}

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  return (
    <AppShell user={loaderData.user}>
      <Outlet />
    </AppShell>
  );
}
