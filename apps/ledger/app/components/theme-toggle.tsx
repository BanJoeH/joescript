import { Monitor, Moon, Sun } from "lucide-react";

import { useTheme } from "~/components/theme-provider";
import { Button } from "~/components/ui/button";
import type { ThemePreference } from "~/lib/theme";
import { cn } from "~/lib/utils";

const options = [
  { value: "light" as const, label: "Light", icon: Sun },
  { value: "dark" as const, label: "Dark", icon: Moon },
  { value: "system" as const, label: "System", icon: Monitor },
] satisfies Array<{
  value: ThemePreference;
  label: string;
  icon: typeof Sun;
}>;

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();

  return (
    <fieldset
      aria-label="Theme"
      className={cn(
        "inline-flex gap-0.5 rounded-full bg-muted p-1 ring-1 ring-border ring-inset",
        className,
      )}
    >
      {options.map(({ value, label, icon: Icon }) => (
        <Button
          aria-label={label}
          aria-pressed={theme === value}
          className={cn(
            "h-7 w-8 rounded-full",
            theme === value
              ? "bg-card text-foreground shadow-[0_1px_3px_rgba(20,22,26,0.14)] hover:bg-card dark:bg-accent"
              : "text-muted-foreground",
          )}
          key={value}
          onClick={() => setTheme(value)}
          size="icon"
          title={label}
          type="button"
          variant="ghost"
        >
          <Icon className="size-4" />
        </Button>
      ))}
    </fieldset>
  );
}
