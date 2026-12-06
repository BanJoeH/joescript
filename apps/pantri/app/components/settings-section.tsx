import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Link } from "~/components/link";
import { CardList, CardListItem } from "~/components/ui/card-list";
import { cn } from "~/lib/utils";

/**
 * A labelled group of rows, the way settings and lists read elsewhere in the
 * redesign: a small uppercase label, then one rounded panel ending in an optional note.
 */
export function SettingsSection({
  title,
  note,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
        {title}
      </h2>
      <CardList className="rounded-xl">
        {children}
        {note ? (
          <CardListItem className="px-4 py-2.5 text-xs text-muted-foreground">{note}</CardListItem>
        ) : null}
      </CardList>
    </section>
  );
}

/** A plain row inside a SettingsSection. */
export function SettingsRow({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <CardListItem className={cn("flex min-h-14 items-center gap-3 px-4 py-2.5", className)}>
      {children}
    </CardListItem>
  );
}

/** A row that goes somewhere: icon, label, optional detail, chevron. */
export function SettingsLinkRow({
  to,
  icon: Icon,
  label,
  detail,
}: {
  to: string;
  icon: LucideIcon;
  label: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <CardListItem>
      <Link
        className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        to={to}
      >
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{label}</span>
          {detail ? <span className="block truncate text-muted-foreground">{detail}</span> : null}
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </CardListItem>
  );
}

/** First letter of a name or email, for a small round avatar. */
export function Initial({ text }: { text: string }) {
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold uppercase text-secondary-foreground"
    >
      {text.trim().charAt(0) || "?"}
    </span>
  );
}

/** A message at the top of a page: an error, or confirmation of what just happened. */
export function PageNotice({
  tone = "info",
  children,
}: {
  tone?: "info" | "error";
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        "rounded-md border bg-card px-3 py-2 text-sm",
        tone === "error" ? "border-destructive/40 text-destructive" : "border-primary/30",
      )}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
    </p>
  );
}
