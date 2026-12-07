import { Link } from "react-router";

import { formatPounds } from "~/lib/money";

type Item = { key: string; label: string; total: number; count: number; to?: string };

/** Horizontal bars with the value at the tip; one series, so no legend. */
export function RankedBars({
  title,
  items,
  empty,
}: {
  title: string;
  items: Item[];
  empty: string;
}) {
  const peak = Math.max(...items.map((item) => item.total), 1);
  return (
    <section className="rounded-[20px] border border-border bg-card p-4 shadow-soft sm:p-5">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {items.map((item) => {
            const label = item.to ? (
              <Link className="hover:underline" to={item.to}>
                {item.label}
              </Link>
            ) : (
              item.label
            );
            return (
              <li key={item.key}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{label}</span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {formatPounds(item.total)}
                  </span>
                </div>
                <div
                  className="mt-1 h-2 w-full"
                  title={`${item.count} payment${item.count === 1 ? "" : "s"}`}
                >
                  <div
                    className="h-2 rounded-r-[4px]"
                    style={{
                      width: `${Math.max((item.total / peak) * 100, 1)}%`,
                      background: "var(--series-personal)",
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Amount and number of payments: a two-line list so names stay readable on a phone. */
export function AmountTable({
  title,
  description,
  rows,
  empty,
}: {
  title: string;
  description?: string;
  rows: Item[];
  empty: string;
}) {
  return (
    <section className="rounded-[20px] border border-border bg-card p-4 shadow-soft sm:p-5">
      <h2 className="font-semibold">{title}</h2>
      {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {rows.map((row) => (
            <li className="flex items-center justify-between gap-3 py-2 text-sm" key={row.key}>
              <div className="min-w-0">
                <p className="truncate">
                  {row.to ? (
                    <Link className="hover:underline" to={row.to}>
                      {row.label}
                    </Link>
                  ) : (
                    row.label
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.count} payment{row.count === 1 ? "" : "s"}
                </p>
              </div>
              <span className="shrink-0 font-medium tabular-nums">{formatPounds(row.total)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
