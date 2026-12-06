import { Check } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { Pill } from "~/components/ui/pill";
import { celebrateTick } from "~/lib/celebrate-sorted-complete";
import { cn } from "~/lib/utils";

function buzz() {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(12);
  }
}

/**
 * A tickable shopping line: a round saffron tick, the name, and its quantity as a
 * pill. Shared by the Menu and In the shop so the two read the same.
 *
 * A tick saves at once, so rows that move away once ticked leave straight away and
 * the next one slides under your finger. It buzzes (where the phone can), puffs a
 * little saffron confetti from the circle, and, where the row stays, springs the
 * circle and strikes the name through.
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
  const circleRef = useRef<HTMLSpanElement>(null);
  const [popping, setPopping] = useState(false);

  function change(next: boolean) {
    if (next) {
      buzz();
      setPopping(true);
      const rect = circleRef.current?.getBoundingClientRect();
      if (rect) {
        void celebrateTick({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
      }
    }
    onToggle(next);
  }

  return (
    <label
      className={cn(
        // relative: the visually hidden checkbox is placed inside the row, so focusing
        // it never makes the browser scroll an outer box to reach it.
        "relative flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-lg",
        className,
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center">
        <input
          checked={checked}
          className="peer sr-only"
          onChange={(event) => change(event.target.checked)}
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
            popping && checked && "tick-pop",
          )}
          onAnimationEnd={() => setPopping(false)}
          ref={circleRef}
        >
          {checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
        </span>
      </span>
      <span
        className={cn("min-w-0 flex-1 text-base leading-snug", checked && "text-muted-foreground")}
      >
        <span className="tick-strike" data-checked={checked}>
          {name}
        </span>
      </span>
      {quantity ? (
        <Pill className="ml-2" muted={checked}>
          {quantity}
        </Pill>
      ) : null}
    </label>
  );
}
