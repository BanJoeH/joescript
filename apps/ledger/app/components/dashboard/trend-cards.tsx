import { SpendDelta } from "~/components/dashboard/delta";
import { formatPounds } from "~/lib/money";
import { monthLabel, monthLongLabel } from "~/lib/months";
import type { DashboardData } from "~/services/spending.engine";

type Trend = DashboardData["trends"][number];

/** Six small columns: the three earlier months muted, the latest three in the accent. */
function MiniBars({ trend }: { trend: Trend }) {
  const peak = Math.max(...trend.series.map((point) => point.total), 1);
  const recentFrom = trend.series.length - 3;
  return (
    <div aria-hidden className="flex h-12 items-end gap-1">
      {trend.series.map((point, index) => (
        <div
          className="group relative flex h-full flex-1 items-end"
          key={point.month}
          title={`${monthLongLabel(point.month)}: ${formatPounds(point.total)}`}
        >
          <div
            className="w-full max-w-6 rounded-t-[4px] transition-opacity group-hover:opacity-80"
            style={{
              height: `${Math.max((point.total / peak) * 100, point.total > 0 ? 4 : 0)}%`,
              background: index >= recentFrom ? "var(--series-personal)" : "var(--series-muted)",
            }}
          />
        </div>
      ))}
    </div>
  );
}

export function TrendCards({ trends }: { trends: Trend[] }) {
  const visible = trends.filter((trend) => trend.recentAverage > 0 || trend.priorAverage > 0);
  const first = trends[0]?.series;
  const window =
    first && first.length >= 6
      ? `${monthLabel(first[3]?.month ?? "")}–${monthLabel(first[5]?.month ?? "")} vs ${monthLabel(first[0]?.month ?? "")}–${monthLabel(first[2]?.month ?? "")}`
      : null;

  return (
    <section aria-labelledby="trends-heading" className="flex flex-col gap-3">
      <div>
        <h2 className="font-semibold" id="trends-heading">
          Flexible spending trends
        </h2>
        <p className="text-xs text-muted-foreground">
          Average of the last 3 full months against the 3 before{window ? ` (${window})` : ""}.
        </p>
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">No flexible spending in this window.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {visible.map((trend) => (
            <article
              className="flex flex-col gap-2 rounded-[18px] border border-border bg-card p-3 shadow-soft"
              key={trend.ruleId ?? "other"}
            >
              <h3 className="truncate text-sm font-medium">{trend.name}</h3>
              <div>
                <p className="text-lg font-semibold tabular-nums">
                  {formatPounds(trend.recentAverage)}
                  <span className="text-xs font-normal text-muted-foreground"> /mo</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  was {formatPounds(trend.priorAverage)}
                </p>
              </div>
              <SpendDelta pct={trend.pct} />
              <MiniBars trend={trend} />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
