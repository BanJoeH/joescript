import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Link } from "~/components/link";

/**
 * A page title with a back link above it, the way the redesigned pages open
 * (In the shop, the recipe page): "‹ Recipes", then the title, with optional
 * actions on the right.
 */
export function BackHeader({
  back,
  title,
  actions,
}: {
  /** Leave out on pages with nowhere obvious to go back to. */
  back?: { to: string; label: ReactNode };
  title: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 pt-1">
      {back ? (
        <Link
          className="-ml-1 inline-flex w-fit items-center gap-0.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          to={back.to}
        >
          <ChevronLeft aria-hidden className="size-4" />
          {back.label}
        </Link>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-xl font-extrabold uppercase tracking-[0.08em]">{title}</h1>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
