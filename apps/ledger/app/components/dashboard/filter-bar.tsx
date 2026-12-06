import { Link, useNavigation, useSearchParams } from "react-router";

import { cn } from "~/lib/utils";
import { RANGE_PRESETS, type RangePreset } from "~/services/spending.engine";

type FilterBarProps = {
  range: RangePreset;
  account: string;
  accounts: { id: string; name: string }[];
};

function Chip({
  to,
  active,
  children,
}: {
  to: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      aria-current={active ? "true" : undefined}
      className={cn(
        "shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
      preventScrollReset
      replace
      to={to}
    >
      {children}
    </Link>
  );
}

/** One row of filters that scope everything on the page. Stored in the URL. */
export function FilterBar({ range, account, accounts }: FilterBarProps) {
  const [searchParams] = useSearchParams();
  const navigation = useNavigation();
  const href = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(key, value);
    next.delete("page");
    return `?${next}`;
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 transition-opacity",
        navigation.state === "loading" && "opacity-70",
      )}
    >
      <nav
        aria-label="Date range"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
      >
        {RANGE_PRESETS.map((preset) => (
          <Chip active={preset.value === range} key={preset.value} to={href("range", preset.value)}>
            {preset.label}
          </Chip>
        ))}
      </nav>
      <nav
        aria-label="Account"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
      >
        <Chip active={account === "all"} to={href("account", "all")}>
          {accounts.length === 2 ? "Both accounts" : "All accounts"}
        </Chip>
        {accounts.map((option) => (
          <Chip active={account === option.id} key={option.id} to={href("account", option.id)}>
            {option.name}
          </Chip>
        ))}
      </nav>
    </div>
  );
}
