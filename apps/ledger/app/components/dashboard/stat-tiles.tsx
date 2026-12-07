import { SpendDelta } from "~/components/dashboard/delta";
import { formatPounds, formatSignedPounds } from "~/lib/money";
import type { DashboardData } from "~/services/spending.engine";

function Tile({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-[18px] border border-border bg-card p-4 shadow-soft">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tracking-tight sm:text-2xl">{value}</span>
      {children}
    </div>
  );
}

export function StatTiles({ headline }: { headline: DashboardData["headline"] }) {
  const { change } = headline;
  const changeLabel =
    change?.kind === "to-date"
      ? "So far vs same days last month"
      : "Monthly average vs previous period";

  return (
    <section aria-label="Headline figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile label="Total spent" value={formatPounds(headline.totalSpent)} />
      <Tile
        label="Average per full month"
        value={
          headline.averagePerFullMonth === null ? "—" : formatPounds(headline.averagePerFullMonth)
        }
      >
        <span className="text-xs text-muted-foreground">
          {headline.fullMonths === 0
            ? "No full months in range"
            : `Over ${headline.fullMonths} full month${headline.fullMonths === 1 ? "" : "s"}`}
        </span>
      </Tile>
      <Tile label="Net into savings pots" value={formatPounds(headline.netIntoPots)} />
      <Tile
        label="Change"
        value={change ? formatSignedPounds(change.current - change.previous) : "—"}
      >
        <SpendDelta pct={change?.pct ?? null} />
        <span className="text-xs text-muted-foreground">
          {change ? changeLabel : "Nothing to compare yet"}
        </span>
      </Tile>
    </section>
  );
}
