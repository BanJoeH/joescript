import { CircleAlert, CircleCheck, TrendingUp } from "lucide-react";
import { Link, useFetcher } from "react-router";

import { formatPounds } from "~/lib/money";
import { monthLabel, monthLongLabel } from "~/lib/months";
import { cn } from "~/lib/utils";
import type { PaceItem, PaceStatus, Pacing } from "~/services/pacing";

const ICONS: Record<PaceStatus, typeof CircleCheck> = {
  over: CircleAlert,
  ahead: TrendingUp,
  "on-track": CircleCheck,
};

function statusText(item: PaceItem) {
  const left = formatPounds(Math.max(0, item.remaining));
  if (item.limitSource === "target") {
    if (item.status === "over") return `${formatPounds(-item.remaining)} over target`;
    if (item.status === "ahead") return `Ahead of pace · ${left} left`;
    return `On track · ${left} left`;
  }
  if (item.status === "over") return `${formatPounds(-item.remaining)} more than usual`;
  if (item.status === "ahead") return "Running above usual";
  return "Within your usual";
}

function pctOf(value: number, limit: number) {
  return Math.max(0, Math.min(100, (value / limit) * 100));
}

function TargetAction({ item }: { item: PaceItem }) {
  const fetcher = useFetcher();
  const busy = fetcher.state !== "idle";
  if (item.limitSource === "target") {
    return (
      <span className="text-muted-foreground">
        {item.usual !== null ? `usual ${formatPounds(item.usual)} · ` : ""}
        <Link className="hover:underline" to={`/rules/${encodeURIComponent(item.id)}`}>
          change
        </Link>
      </span>
    );
  }
  if (!item.suggestedTarget) return null;
  return (
    <fetcher.Form action="/?index" className="inline" method="post">
      <input name="ruleId" type="hidden" value={item.id} />
      <input name="target" type="hidden" value={String(item.suggestedTarget / 100)} />
      <button
        className="font-medium text-primary hover:underline disabled:opacity-60"
        disabled={busy}
        name="intent"
        title="10% below your usual month. Change it any time on the Rules page."
        type="submit"
        value="set-target"
      >
        {busy ? "Saving…" : `Set target ${formatPounds(item.suggestedTarget)}`}
      </button>
    </fetcher.Form>
  );
}

function PaceRow({ item, day }: { item: PaceItem; day: number }) {
  const Icon = ICONS[item.status];
  const good = item.status === "on-track";
  return (
    <li className="flex flex-col gap-1.5 py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="min-w-0 truncate text-sm font-medium">
          <Link
            className="hover:underline"
            to={`/transactions?range=this-month&rule=${encodeURIComponent(item.id)}`}
          >
            {item.name}
          </Link>
          {item.kind === "watch" ? (
            <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">watch list</span>
          ) : null}
        </h3>
        <p className="shrink-0 text-sm tabular-nums">
          <span className="font-semibold">{formatPounds(item.spent)}</span>
          <span className="text-muted-foreground">
            {item.limitSource === "target"
              ? ` of ${formatPounds(item.limit)}`
              : ` · usual ${formatPounds(item.limit)}`}
          </span>
        </p>
      </div>
      <div
        aria-label={`${formatPounds(item.spent)} spent; ${item.limitSource === "target" ? "target" : "usual month"} ${formatPounds(item.limit)}; usually ${formatPounds(item.expected)} by day ${day}`}
        className="relative h-1.5 rounded-full bg-muted"
        role="img"
      >
        <div
          className={cn(
            "h-full rounded-full",
            item.status === "over" ? "bg-[var(--delta-bad)]" : "bg-primary",
          )}
          style={{ width: `${pctOf(item.spent, item.limit)}%` }}
        />
        <div
          aria-hidden
          className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground/70"
          style={{ left: `calc(${pctOf(item.expected, item.limit)}% - 1px)` }}
        />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
        <span
          className={cn(
            "inline-flex items-center gap-1 font-semibold",
            good ? "text-[var(--delta-good)]" : "text-[var(--delta-bad)]",
          )}
        >
          <Icon aria-hidden size={13} strokeWidth={2.25} />
          {statusText(item)}
        </span>
        <span className="flex items-baseline gap-2 tabular-nums">
          <TargetAction item={item} />
          <span className="text-muted-foreground">
            {monthLabel(item.lastMonth.month).split(" ")[0]} {formatPounds(item.lastMonth.spent)}
          </span>
        </span>
      </div>
    </li>
  );
}

/**
 * This month, group by group: against a target where one is set, otherwise
 * against the usual month. Always both accounts, whatever the filter.
 */
export function TargetPacing({ pacing }: { pacing: Pacing }) {
  const needsAttention = pacing.items.filter((item) => item.status !== "on-track").length;
  const monthName = monthLongLabel(pacing.month).split(" ")[0];
  return (
    <section aria-labelledby="pacing-heading" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-semibold" id="pacing-heading">
          {monthName} so far
        </h2>
        <p className="text-xs text-muted-foreground">
          Day {pacing.day} of {pacing.days} · both accounts
          {pacing.items.length > 0
            ? ` · ${needsAttention === 0 ? "all on track" : `${needsAttention} running high`}`
            : ""}
        </p>
      </div>
      {pacing.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          After three full months of history, each group is compared with your usual month here. You
          can also set a target on any group on the{" "}
          <Link className="font-medium text-primary hover:underline" to="/rules">
            Rules page
          </Link>
          .
        </p>
      ) : (
        <div className="rounded-[20px] border border-border bg-card px-4 py-2 shadow-soft sm:px-5">
          <ul className="grid grid-cols-1 gap-x-8 divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            {pacing.items.map((item) => (
              <PaceRow day={pacing.day} item={item} key={item.id} />
            ))}
          </ul>
          <p className="border-t border-border pt-2 pb-1 text-[11px] text-muted-foreground">
            Compared with your target where you have set one, otherwise your usual month (the median
            of the last {pacing.usualMonths.length} full months). The tick is where you would
            usually be by day {pacing.day}.
          </p>
        </div>
      )}
    </section>
  );
}
