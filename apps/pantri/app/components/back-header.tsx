import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { Link } from "~/components/link";
import { HeaderBackSlot, ShellSlotFill, useHasShellSlot } from "~/components/shell-slot";
import { cn } from "~/lib/utils";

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
      {back ? <BackLink {...back} /> : null}
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-xl font-extrabold uppercase tracking-[0.08em]">{title}</h1>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

/**
 * "‹ Recipes". On a phone page without the dock it lives in the app's fixed header
 * instead, so it stays in reach however far down the page you've scrolled.
 */
export function BackLink({
  to,
  label,
  className,
}: {
  to: string;
  label: ReactNode;
  className?: string;
}) {
  const inHeader = useHasShellSlot(HeaderBackSlot);
  return (
    <>
      {inHeader ? (
        <ShellSlotFill slot={HeaderBackSlot}>
          <Link
            className="-ml-1 flex h-9 min-w-0 items-center gap-0.5 rounded-sm pr-1 text-base font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            to={to}
          >
            <ChevronLeft aria-hidden className="size-5 shrink-0" />
            <span className="truncate">{label}</span>
          </Link>
        </ShellSlotFill>
      ) : null}
      <Link
        className={cn(
          "-ml-1 inline-flex w-fit items-center gap-0.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          inHeader && "max-md:hidden",
          className,
        )}
        to={to}
      >
        <ChevronLeft aria-hidden className="size-4" />
        {label}
      </Link>
    </>
  );
}
