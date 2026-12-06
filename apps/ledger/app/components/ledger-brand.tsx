import { PoundSterling } from "lucide-react";
import { Link } from "react-router";

import { cn } from "~/lib/utils";

type LedgerBrandProps = {
  className?: string;
  titleClassName?: string;
  to?: string | null;
};

export function LedgerBrand({ className, titleClassName, to = "/" }: LedgerBrandProps) {
  const content = (
    <span className={cn("flex items-center gap-2", className)}>
      <span
        aria-hidden
        className="flex size-8 items-center justify-center rounded-[22%] bg-primary text-primary-foreground"
      >
        <PoundSterling size={18} strokeWidth={2.25} />
      </span>
      <span className={cn("text-lg font-bold tracking-tight text-foreground", titleClassName)}>
        Ledger
      </span>
    </span>
  );

  if (to === null || to === "") {
    return content;
  }

  return (
    <Link className="inline-flex" to={to}>
      {content}
    </Link>
  );
}
