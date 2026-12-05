import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

/** A small saffron count or quantity, e.g. the ×2 on the Menu or 500g in the shop. */
export function Pill({
  children,
  muted = false,
  className,
}: {
  children: ReactNode;
  /** Grey instead of saffron, for something already ticked off. */
  muted?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full px-2 text-xs font-bold leading-6",
        muted ? "bg-secondary text-muted-foreground" : "bg-primary text-primary-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}
