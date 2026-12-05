import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { Pill } from "~/components/ui/pill";
import { cn } from "~/lib/utils";

/**
 * A tickable shopping line: a round saffron tick, the name, and its quantity as a
 * pill. Shared by the Menu and In the shop so the two read the same.
 */
export function TickRow({
  checked,
  onToggle,
  name,
  quantity,
  className,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  name: ReactNode;
  quantity?: string | null;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-lg",
        className,
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center">
        <input
          checked={checked}
          className="peer sr-only"
          onChange={(event) => onToggle(event.target.checked)}
          type="checkbox"
        />
        <span
          aria-hidden
          className={cn(
            "flex size-6 items-center justify-center rounded-full border-2 transition-colors",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-card",
            checked
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/70",
          )}
        >
          {checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
        </span>
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 text-base leading-snug",
          checked && "text-muted-foreground line-through",
        )}
      >
        {name}
      </span>
      {quantity ? (
        <Pill className="ml-2" muted={checked}>
          {quantity}
        </Pill>
      ) : null}
    </label>
  );
}
