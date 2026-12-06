import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatPounds, formatPoundsCompact } from "~/lib/money";
import { monthLabel, monthLongLabel } from "~/lib/months";

export type Series = { key: string; label: string; color: string };

export type MonthDatum = { month: string; partial: boolean } & Record<
  string,
  number | string | boolean
>;

type StackedMonthChartProps = {
  title: string;
  description?: string;
  series: Series[];
  data: MonthDatum[];
};

function value(datum: MonthDatum, key: string) {
  const raw = datum[key];
  return typeof raw === "number" ? raw : 0;
}

type TooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: unknown }>;
  series: Series[];
};

function ChartTooltip({ active, payload, series }: TooltipProps) {
  const datum = payload?.[0]?.payload as MonthDatum | undefined;
  if (!active || !datum) return null;
  const total = series.reduce((sum, s) => sum + value(datum, s.key), 0);
  return (
    <div className="min-w-40 rounded-xl border border-border bg-card px-3 py-2 text-xs shadow-soft">
      <p className="mb-1 font-medium text-muted-foreground">
        {monthLongLabel(datum.month)}
        {datum.partial ? " (partial)" : ""}
      </p>
      {series.map((s) => (
        <p className="flex items-center justify-between gap-4" key={s.key}>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span
              aria-hidden
              className="inline-block h-0.5 w-3 rounded"
              style={{ background: s.color }}
            />
            {s.label}
          </span>
          <span className="font-semibold tabular-nums text-foreground">
            {formatPounds(value(datum, s.key))}
          </span>
        </p>
      ))}
      <p className="mt-1 flex justify-between gap-4 border-t border-border pt-1">
        <span className="text-muted-foreground">Total</span>
        <span className="font-semibold tabular-nums">{formatPounds(total)}</span>
      </p>
    </div>
  );
}

/** Monthly columns stacked by series, with legend, hover readout and a table view. */
export function StackedMonthChart({ title, description, series, data }: StackedMonthChartProps) {
  const [showTable, setShowTable] = useState(false);
  const lastKey = series[series.length - 1]?.key;

  return (
    <section className="rounded-[20px] border border-border bg-card p-4 shadow-soft sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
        <button
          className="text-xs font-medium text-primary hover:underline"
          onClick={() => setShowTable((shown) => !shown)}
          type="button"
        >
          {showTable ? "Show chart" : "Show table"}
        </button>
      </div>

      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {series.map((s) => (
          <li className="flex items-center gap-1.5" key={s.key}>
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-[3px]"
              style={{ background: s.color }}
            />
            {s.label}
          </li>
        ))}
      </ul>

      {showTable ? (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-medium">Month</th>
                {series.map((s) => (
                  <th className="py-1 text-right font-medium" key={s.key}>
                    {s.label}
                  </th>
                ))}
                <th className="py-1 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((datum) => (
                <tr className="border-t border-border" key={datum.month}>
                  <td className="py-1">
                    {monthLabel(datum.month)}
                    {datum.partial ? (
                      <span className="text-muted-foreground"> · partial</span>
                    ) : null}
                  </td>
                  {series.map((s) => (
                    <td className="py-1 text-right" key={s.key}>
                      {formatPounds(value(datum, s.key))}
                    </td>
                  ))}
                  <td className="py-1 text-right font-medium">
                    {formatPounds(series.reduce((sum, s) => sum + value(datum, s.key), 0))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-60 w-full">
          <ResponsiveContainer
            height="100%"
            initialDimension={{ width: 320, height: 240 }}
            minWidth={0}
            width="100%"
          >
            <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
              <XAxis
                axisLine={{ stroke: "var(--chart-axis)" }}
                dataKey="month"
                interval="preserveStartEnd"
                minTickGap={16}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickFormatter={(month: string) => monthLabel(month)}
                tickLine={false}
              />
              <YAxis
                axisLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickFormatter={(pence: number) => formatPoundsCompact(pence)}
                tickLine={false}
                width={52}
              />
              <Tooltip
                content={(props) => (
                  <ChartTooltip active={props.active} payload={props.payload} series={series} />
                )}
                cursor={{ fill: "var(--muted)", opacity: 0.6 }}
              />
              {series.map((s) => (
                <Bar
                  dataKey={s.key}
                  fill={s.color}
                  isAnimationActive={false}
                  key={s.key}
                  maxBarSize={24}
                  name={s.label}
                  radius={s.key === lastKey ? [4, 4, 0, 0] : 0}
                  stackId="month"
                  stroke="var(--card)"
                  strokeWidth={1}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
