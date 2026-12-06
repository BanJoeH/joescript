import { Link, useNavigation, useSearchParams } from "react-router";

import { cn } from "~/lib/utils";
import { RANGE_PRESETS, type RangePreset } from "~/services/spending.engine";

type FilterBarProps = {
  range: RangePreset;
  account: string;
  accounts: { id: string; name: string }[];
};

function Segment({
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
        "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
        active
          ? "bg-card text-foreground shadow-[0_1px_3px_rgba(20,22,26,0.14)] dark:bg-accent"
          : "text-muted-foreground hover:text-foreground",
      )}
      preventScrollReset
      replace
      to={to}
    >
      {children}
    </Link>
  );
}

const TRACK = "flex w-max gap-0.5 rounded-full bg-muted p-1 ring-1 ring-border ring-inset";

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
        "flex flex-wrap items-center gap-x-3 gap-y-2 transition-opacity",
        navigation.state === "loading" && "opacity-70",
      )}
    >
      <nav
        aria-label="Date range"
        className="-mx-4 max-w-[100vw] overflow-x-auto px-4 sm:mx-0 sm:px-0"
      >
        <div className={TRACK}>
          {RANGE_PRESETS.map((preset) => (
            <Segment
              active={preset.value === range}
              key={preset.value}
              to={href("range", preset.value)}
            >
              {preset.label}
            </Segment>
          ))}
        </div>
      </nav>
      <nav aria-label="Account">
        <div className={TRACK}>
          <Segment active={account === "all"} to={href("account", "all")}>
            {accounts.length === 2 ? "Both" : "All"}
          </Segment>
          {accounts.map((option) => (
            <Segment active={account === option.id} key={option.id} to={href("account", option.id)}>
              {option.name}
            </Segment>
          ))}
        </div>
      </nav>
    </div>
  );
}
