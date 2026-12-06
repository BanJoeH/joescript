import { CircleAlert, CircleCheck, LoaderCircle, RefreshCw } from "lucide-react";
import { Form, Link, useNavigation } from "react-router";

import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { formatDateTime } from "~/lib/dates";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/sync";

export { action, loader } from "./sync.server";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Sync · Ledger" }];
}

const numberFormat = new Intl.NumberFormat("en-GB");

function duration(start: Date, end: Date | null) {
  if (!end) return "—";
  const seconds = (end.getTime() - start.getTime()) / 1000;
  return seconds < 60 ? `${seconds.toFixed(1)}s` : `${Math.round(seconds / 60)}m`;
}

export default function SyncPage({ loaderData, actionData }: Route.ComponentProps) {
  const { runs, sources, counts, serviceAccountEmail, sheetConfigured } = loaderData;
  const navigation = useNavigation();
  const pendingIntent =
    navigation.state === "submitting" ? navigation.formData?.get("intent") : null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <p className="text-sm text-muted-foreground">
          <Link className="hover:underline" to="/settings">
            Settings
          </Link>{" "}
          / Sync
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Sync</h1>
        <p className="text-sm text-muted-foreground">
          Reads the Monzo Google Sheets export (read-only) every day at about 4am, with a full check
          on Sundays.
        </p>
      </div>

      {actionData?.error ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {actionData.error}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Sync now</CardTitle>
          <CardDescription>
            A normal sync re-reads the last few hundred rows. A full sync reads everything, picks up
            older recategorisations and removed rows, and re-encrypts rows after a key change.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Form method="post">
            <input name="intent" type="hidden" value="sync" />
            <Button disabled={pendingIntent != null} type="submit">
              {pendingIntent === "sync" ? (
                <LoaderCircle className="animate-spin" size={16} />
              ) : (
                <RefreshCw size={16} />
              )}
              Sync now
            </Button>
          </Form>
          <Form method="post">
            <input name="intent" type="hidden" value="full" />
            <Button disabled={pendingIntent != null} type="submit" variant="outline">
              {pendingIntent === "full" ? (
                <LoaderCircle className="animate-spin" size={16} />
              ) : null}
              Full sync
            </Button>
          </Form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sources</CardTitle>
          <CardDescription>
            {numberFormat.format(counts.active)} transactions stored.
            {counts.staleKey > 0
              ? ` ${numberFormat.format(counts.staleKey)} were encrypted with an older key — run a full sync.`
              : null}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {sources.length === 0 ? (
            <p className="text-muted-foreground">
              {sheetConfigured
                ? "Sources are created on the first sync."
                : "Set MONZO_SHEET_ID, then run a sync."}
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-md border">
              {sources.map((source) => (
                <li
                  className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2"
                  key={source.id}
                >
                  <span>
                    <span className="font-medium">{source.accountName}</span>
                    <span className="block text-muted-foreground">{source.tabName}</span>
                  </span>
                  <span className="text-right text-muted-foreground">
                    {numberFormat.format(source.lastRowCount)} rows
                    <span className="block">
                      {source.lastSyncedAt ? formatDateTime(source.lastSyncedAt) : "Never synced"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-muted-foreground">
            Service account:{" "}
            {serviceAccountEmail ? (
              <code className="break-all text-foreground">{serviceAccountEmail}</code>
            ) : (
              "GOOGLE_SERVICE_ACCOUNT_JSON is not set."
            )}
            {serviceAccountEmail ? " — share the sheet with this address as Viewer only." : null}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sync log</CardTitle>
        </CardHeader>
        <CardContent>
          {runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No syncs yet.</p>
          ) : (
            <ul className="space-y-2">
              {runs.map((run) => (
                <li className="rounded-md border px-3 py-2 text-sm" key={run.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-medium">
                      {run.status === "succeeded" ? (
                        <CircleCheck className="text-primary" size={16} />
                      ) : run.status === "failed" ? (
                        <CircleAlert className="text-destructive" size={16} />
                      ) : (
                        <LoaderCircle className="animate-spin" size={16} />
                      )}
                      {formatDateTime(run.startedAt)}
                    </span>
                    <span className="text-muted-foreground">
                      {run.trigger === "cron" ? "Scheduled" : "Manual"} · {run.mode} ·{" "}
                      {duration(run.startedAt, run.finishedAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    Read {numberFormat.format(run.rowsRead)} · added{" "}
                    {numberFormat.format(run.inserted)} · updated {numberFormat.format(run.updated)}{" "}
                    · removed {numberFormat.format(run.removed)}
                    {run.skipped > 0 ? ` · skipped ${numberFormat.format(run.skipped)}` : ""}
                  </p>
                  {run.error ? <p className={cn("mt-1 text-destructive")}>{run.error}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
