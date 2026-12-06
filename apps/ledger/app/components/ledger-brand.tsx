import { Link } from "react-router";

import { cn } from "~/lib/utils";

/** The mark: a geometric coral L on near-black. Same shape as the app icons. */
export function LedgerMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 64 64">
      <rect
        className="dark:stroke-[#2a2d33]"
        fill="#14161a"
        height="62"
        rx="14"
        width="62"
        x="1"
        y="1"
      />
      <path d="M21 15h9v26h17v9H21z" fill="var(--brand)" />
    </svg>
  );
}

type LedgerBrandProps = {
  className?: string;
  titleClassName?: string;
  to?: string | null;
};

export function LedgerBrand({ className, titleClassName, to = "/" }: LedgerBrandProps) {
  const content = (
    <span className={cn("flex items-center gap-2", className)}>
      <LedgerMark className="size-8" />
      <span className={cn("text-lg font-extrabold tracking-tight text-foreground", titleClassName)}>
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
