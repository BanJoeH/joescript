import { Sun } from "lucide-react";

import { useWakeLock } from "~/lib/use-wake-lock";
import { cn } from "~/lib/utils";

/**
 * Keeps the screen awake while this is on screen (in the shop, cooking). Hidden
 * where the browser has no Screen Wake Lock. `compact` matches the cook view's
 * small toolbar icons.
 */
export function KeepScreenOnToggle({ compact = false }: { compact?: boolean }) {
  const wakeLock = useWakeLock();
  if (!wakeLock.supported) return null;
  return (
    <button
      aria-label="Keep screen on"
      aria-pressed={wakeLock.enabled}
      className={cn(
        "flex shrink-0 items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        compact ? "size-9 rounded-md" : "size-11 rounded-xl border",
        wakeLock.enabled
          ? "border-primary bg-primary text-primary-foreground"
          : compact
            ? "text-foreground hover:bg-accent"
            : "border-input text-foreground hover:bg-accent",
      )}
      onClick={() => wakeLock.setEnabled(!wakeLock.enabled)}
      title={wakeLock.enabled ? "Screen stays on" : "Keep screen on"}
      type="button"
    >
      <Sun aria-hidden className={compact ? "size-4" : "size-5"} />
    </button>
  );
}
