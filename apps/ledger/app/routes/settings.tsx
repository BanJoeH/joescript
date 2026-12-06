import { LogOut } from "lucide-react";
import { Form, Link } from "react-router";

import { ThemeToggle } from "~/components/theme-toggle";
import { Button } from "~/components/ui/button";
import { isLedgerAdmin } from "~/lib/admin";
import { getLedgerEnv } from "~/lib/context.server";
import { requireLedgerSession } from "~/lib/session.server";

import type { Route } from "./+types/settings";

export async function loader({ request }: Route.LoaderArgs) {
  const { session } = await requireLedgerSession(request, getLedgerEnv());
  return {
    name: session.user.name,
    email: session.user.email,
    isAdmin: isLedgerAdmin(session.user.email),
  };
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Settings · Ledger" }];
}

export default function SettingsPage({ loaderData }: Route.ComponentProps) {
  const { name, email, isAdmin } = loaderData;

  return (
    <div className="mx-auto max-w-xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Appearance, data, and account.</p>
      </div>

      <section className="rounded-[20px] border border-border bg-card p-5 shadow-soft">
        <h2 className="text-sm font-medium text-muted-foreground">Signed in as</h2>
        <div className="mt-1">
          {name ? <p className="font-semibold">{name}</p> : null}
          <p className="text-sm text-muted-foreground">{email}</p>
        </div>
      </section>

      <section className="space-y-3 rounded-[20px] border border-border bg-card p-5 shadow-soft">
        <div>
          <h2 className="font-semibold">Appearance</h2>
          <p className="text-sm text-muted-foreground">Choose light, dark, or match the system.</p>
        </div>
        <ThemeToggle />
      </section>

      {isAdmin ? (
        <section className="rounded-[20px] border border-border bg-card p-5 shadow-soft">
          <h2 className="font-semibold">Admin</h2>
          <p className="mt-1 text-sm text-muted-foreground">Sheet sync and who can sign in.</p>
          <div className="mt-3 flex flex-col gap-2 text-sm font-medium">
            <Link className="text-primary hover:underline" to="/sync">
              Sync and sync log
            </Link>
            <Link className="text-primary hover:underline" to="/admin/allowed-emails">
              Invited emails
            </Link>
          </div>
        </section>
      ) : null}

      <Form action="/logout" method="post">
        <Button className="w-full rounded-2xl" type="submit" variant="outline">
          <LogOut size={18} strokeWidth={1.75} />
          Sign out
        </Button>
      </Form>
    </div>
  );
}
