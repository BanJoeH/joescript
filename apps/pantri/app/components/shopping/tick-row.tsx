import { Check } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Pill } from "~/components/ui/pill";
import { cn } from "~/lib/utils";

/** How long a tick shows before it is saved, so the row doesn't vanish mid-animation. */
const TICK_SETTLE_MS = 250;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function buzz() {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(12);
  }
}

/**
 * A tickable shopping line: a round saffron tick, the name, and its quantity as a
 * pill. Shared by the Menu and In the shop so the two read the same.
 *
 * Ticking springs the circle, strikes the name through and buzzes (where the phone
 * can), then saves a moment later, so rows that move away once ticked are seen to
 * tick first. Unticking saves at once.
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
  const [ticking, setTicking] = useState(false);
  const timerRef = useRef<number | null>(null);
  const commitRef = useRef<(() => void) | null>(null);
  const shown = checked || ticking;

  // Leaving the page mid-tick still saves it.
  useEffect(
    () => () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
      commitRef.current?.();
    },
    [],
  );

  function cancelPending() {
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    commitRef.current = null;
    setTicking(false);
  }

  function change(next: boolean) {
    if (!next) {
      if (ticking && !checked) {
        cancelPending();
        return;
      }
      onToggle(false);
      return;
    }
    buzz();
    if (prefersReducedMotion()) {
      onToggle(true);
      return;
    }
    const commit = () => {
      commitRef.current = null;
      timerRef.current = null;
      onToggle(true);
    };
    commitRef.current = commit;
    setTicking(true);
    timerRef.current = window.setTimeout(() => {
      commit();
      setTicking(false);
    }, TICK_SETTLE_MS);
  }

  return (
    <label
      className={cn(
        "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-lg",
        className,
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center">
        <input
          checked={shown}
          className="peer sr-only"
          onChange={(event) => change(event.target.checked)}
          type="checkbox"
        />
        <span
          aria-hidden
          className={cn(
            "flex size-6 items-center justify-center rounded-full border-2 transition-colors",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-card",
            shown
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/70",
            ticking && "tick-pop",
          )}
        >
          {shown ? <Check className="size-3.5" strokeWidth={3} /> : null}
        </span>
      </span>
      <span
        className={cn("min-w-0 flex-1 text-base leading-snug", shown && "text-muted-foreground")}
      >
        <span className="tick-strike" data-checked={shown}>
          {name}
        </span>
      </span>
      {quantity ? (
        <Pill className="ml-2" muted={shown}>
          {quantity}
        </Pill>
      ) : null}
    </label>
  );
}
