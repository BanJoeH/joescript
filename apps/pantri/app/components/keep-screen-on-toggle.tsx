import { Sun } from "lucide-react";

import { useWakeLock } from "~/lib/use-wake-lock";
import { cn } from "~/lib/utils";

/**
 * Keeps the screen awake while this is on screen (in the shop, cooking). Hidden
 * where the browser has no Screen Wake Lock. `labelled` is the small pill with text
 * the cook view uses; the default is a square icon button.
 */
export function KeepScreenOnToggle({ labelled = false }: { labelled?: boolean }) {
  const wakeLock = useWakeLock();
  // Drawn before the browser is known (most have the API), so it doesn't pop in; gone
  // only where the API is missing.
  if (wakeLock.supported === false) return null;
  const on = wakeLock.enabled;

  return (
    <button
      aria-label={labelled ? undefined : "Keep screen on"}
      aria-pressed={on}
      className={cn(
        "flex shrink-0 items-center justify-center border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        labelled ? "h-9 gap-1.5 rounded-full px-3 text-xs font-semibold" : "size-11 rounded-xl",
        on
          ? labelled
            ? "border-primary bg-primary/15 text-primary"
            : "border-primary bg-primary text-primary-foreground"
          : labelled
            ? "border-border bg-card text-muted-foreground hover:text-foreground"
            : "border-input text-foreground hover:bg-accent",
      )}
      disabled={wakeLock.supported !== true}
      onClick={() => wakeLock.setEnabled(!on)}
      title={labelled ? undefined : on ? "Screen stays on" : "Keep screen on"}
      type="button"
    >
      <Sun aria-hidden className={labelled ? "size-3.5" : "size-5"} />
      {labelled ? "Keep screen on" : null}
    </button>
  );
}
