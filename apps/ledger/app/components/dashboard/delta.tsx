import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

import { formatPct } from "~/lib/money";
import { cn } from "~/lib/utils";

/** Spending change: down is good (green), up is bad (red). Always icon + text, never colour alone. */
export function SpendDelta({ pct, className }: { pct: number | null; className?: string }) {
  if (pct === null) {
    return <span className={cn("text-xs text-muted-foreground", className)}>No comparison</span>;
  }
  const flat = Math.round(pct) === 0;
  const down = pct < 0;
  const Icon = flat ? Minus : down ? ArrowDownRight : ArrowUpRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums",
        flat
          ? "text-muted-foreground"
          : down
            ? "text-[var(--delta-good)]"
            : "text-[var(--delta-bad)]",
        className,
      )}
    >
      <Icon aria-hidden size={14} strokeWidth={2.25} />
      {flat ? "No change" : `${formatPct(pct)} ${down ? "less" : "more"}`}
    </span>
  );
}
