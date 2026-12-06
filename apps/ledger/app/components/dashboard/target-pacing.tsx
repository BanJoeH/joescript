import { CircleAlert, CircleCheck, TrendingUp } from "lucide-react";
import { Link } from "react-router";

import { formatPounds } from "~/lib/money";
import { monthLabel, monthLongLabel } from "~/lib/months";
import { cn } from "~/lib/utils";
import type { PaceStatus, Pacing, TargetPace } from "~/services/pacing";

const STATUS: Record<
  PaceStatus,
  { icon: typeof CircleCheck; tone: string; text: (target: TargetPace) => string }
> = {
  over: {
    icon: CircleAlert,
    tone: "text-[var(--delta-bad)]",
    text: (target) => `${formatPounds(-target.remaining)} over target`,
  },
  ahead: {
    icon: TrendingUp,
    tone: "text-[var(--delta-bad)]",
    text: (target) => `Ahead of pace · ${formatPounds(target.remaining)} left`,
  },
  "on-track": {
    icon: CircleCheck,
    tone: "text-[var(--delta-good)]",
    text: (target) => `On track · ${formatPounds(target.remaining)} left`,
  },
};

function pctOf(value: number, target: number) {
  return Math.max(0, Math.min(100, (value / target) * 100));
}

function TargetRow({ target, day }: { target: TargetPace; day: number }) {
  const status = STATUS[target.status];
  const Icon = status.icon;
  return (
    <li>
      <Link
        className="-mx-2 flex flex-col gap-1.5 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/50"
        to={`/transactions?range=this-month&rule=${encodeURIComponent(target.id)}`}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="min-w-0 truncate text-sm font-medium">
            {target.name}
            {target.kind === "watch" ? (
              <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                watch list
              </span>
            ) : null}
          </h3>
          <p className="shrink-0 text-sm tabular-nums">
            <span className="font-semibold">{formatPounds(target.spent)}</span>
            <span className="text-muted-foreground"> of {formatPounds(target.target)}</span>
          </p>
        </div>
        <div
          aria-label={`${formatPounds(target.spent)} spent of ${formatPounds(target.target)}; pace for day ${day} is ${formatPounds(target.expected)}`}
          className="relative h-1.5 rounded-full bg-muted"
          role="img"
        >
          <div
            className={cn(
              "h-full rounded-full",
              target.status === "over" ? "bg-[var(--delta-bad)]" : "bg-primary",
            )}
            style={{ width: `${pctOf(target.spent, target.target)}%` }}
          />
          <div
            aria-hidden
            className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground/70"
            style={{ left: `calc(${pctOf(target.expected, target.target)}% - 1px)` }}
          />
        </div>
        <div className="flex items-baseline justify-between gap-3 text-xs">
          <span className={cn("inline-flex items-center gap-1 font-semibold", status.tone)}>
            <Icon aria-hidden size={13} strokeWidth={2.25} />
            {status.text(target)}
          </span>
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {monthLabel(target.lastMonth.month).split(" ")[0]}{" "}
            {formatPounds(target.lastMonth.spent)}
          </span>
        </div>
      </Link>
    </li>
  );
}

/** This month's spending against each target. Always both accounts, whatever the filter. */
export function TargetPacing({ pacing }: { pacing: Pacing }) {
  const needsAttention = pacing.targets.filter((target) => target.status !== "on-track").length;
  return (
    <section aria-labelledby="targets-heading" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-semibold" id="targets-heading">
          {monthLongLabel(pacing.month).split(" ")[0]} targets
        </h2>
        <p className="text-xs text-muted-foreground">
          Day {pacing.day} of {pacing.days} · both accounts
          {pacing.targets.length > 0
            ? ` · ${needsAttention === 0 ? "all on track" : `${needsAttention} to watch`}`
            : ""}
        </p>
      </div>
      {pacing.targets.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          Give a flexible group or watch-list item a monthly target to see how this month is going.{" "}
          <Link className="font-medium text-primary hover:underline" to="/rules">
            Set targets on the Rules page
          </Link>
        </p>
      ) : (
        <div className="rounded-[20px] border border-border bg-card px-4 py-2 shadow-soft sm:px-5">
          <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {pacing.targets.map((target) => (
              <TargetRow day={pacing.day} key={target.id} target={target} />
            ))}
          </ul>
          <p className="border-t border-border pt-2 pb-1 text-[11px] text-muted-foreground">
            The tick on each bar is where spending would be today if spread evenly over the month.
          </p>
        </div>
      )}
    </section>
  );
}
