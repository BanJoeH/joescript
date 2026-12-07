import { Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Form, Link } from "react-router";

import { FilterBar } from "~/components/dashboard/filter-bar";
import { cn } from "~/lib/utils";
import { OTHER_FLEXIBLE, type RuleKind } from "~/services/rules";
import type { RangePreset } from "~/services/spending.engine";

const KIND_LABEL = {
  commitment: "Commitments",
  group: "Flexible groups",
  watch: "Watch list",
} as const;

const FIELD =
  "h-10 w-full rounded-full border border-input bg-card px-4 text-sm text-foreground sm:w-auto";

type TransactionFiltersProps = {
  scope: { range: RangePreset; account: string };
  accounts: { id: string; name: string }[];
  filters: { q: string; category: string; rule: string; spendingOnly: boolean };
  categories: string[];
  rules: { id: string; name: string; kind: RuleKind }[];
};

/**
 * Search stays in view; on phones the other filters (range and account
 * included) live in a bottom sheet, and on larger screens they sit inline.
 */
export function TransactionFilters({
  scope,
  accounts,
  filters,
  categories,
  rules,
}: TransactionFiltersProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const active = [filters.category, filters.rule, filters.spendingOnly].filter(Boolean).length;
  const clearHref = `?${new URLSearchParams({ range: scope.range, account: scope.account })}`;

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
      trigger.current?.focus();
    };
  }, [open]);

  return (
    <Form
      className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
      method="get"
      onSubmit={() => setOpen(false)}
      replace
    >
      <input name="range" type="hidden" value={scope.range} />
      <input name="account" type="hidden" value={scope.account} />
      <div className="flex gap-2 sm:min-w-64 sm:flex-1">
        <div className="relative flex-1">
          <label className="sr-only" htmlFor="q">
            Search
          </label>
          <Search
            aria-hidden="true"
            className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
            size={16}
          />
          <input
            className={cn(FIELD, "pl-10 placeholder:text-muted-foreground sm:w-full")}
            defaultValue={filters.q}
            id="q"
            maxLength={100}
            name="q"
            placeholder="Search payee, notes…"
            type="search"
          />
        </div>
        <button
          aria-expanded={open}
          aria-haspopup="dialog"
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm font-medium sm:hidden"
          onClick={() => setOpen(true)}
          ref={trigger}
          type="button"
        >
          <SlidersHorizontal aria-hidden="true" size={16} />
          Filters
          {active > 0 ? (
            <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              {active}
            </span>
          ) : null}
        </button>
      </div>

      {open ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] sm:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <section
        aria-label="Filters"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] flex-col gap-4 overflow-y-auto rounded-t-[28px] border-t border-border bg-popover px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(20,22,26,0.2)]",
          open ? "flex" : "hidden",
          "sm:static sm:z-auto sm:flex sm:max-h-none sm:flex-row sm:flex-wrap sm:items-center sm:gap-2 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none",
        )}
        // A modal sheet on phones while open; an inline group otherwise.
        {...(open ? { role: "dialog", "aria-modal": true } : {})}
      >
        <div className="flex flex-col gap-3 sm:hidden">
          <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-border" />
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Filters</h2>
            <button
              aria-label="Close filters"
              className="grid size-9 place-items-center rounded-full bg-muted"
              onClick={() => setOpen(false)}
              ref={closeButton}
              type="button"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </div>
          <FilterBar account={scope.account} accounts={accounts} range={scope.range} />
        </div>

        <div className="flex flex-col gap-1.5 text-sm font-medium sm:contents">
          <label className="sm:sr-only" htmlFor="filter-category">
            Category
          </label>
          <select
            className={FIELD}
            defaultValue={filters.category}
            id="filter-category"
            name="category"
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5 text-sm font-medium sm:contents">
          <label className="sm:sr-only" htmlFor="filter-rule">
            Rule
          </label>
          <select className={FIELD} defaultValue={filters.rule} id="filter-rule" name="rule">
            <option value="">Any rule</option>
            {(["commitment", "group", "watch"] as const).map((kind) => (
              <optgroup key={kind} label={KIND_LABEL[kind]}>
                {rules
                  .filter((rule) => rule.kind === kind)
                  .map((rule) => (
                    <option key={rule.id} value={rule.id}>
                      {rule.name}
                    </option>
                  ))}
                {kind === "group" ? <option value="other">{OTHER_FLEXIBLE}</option> : null}
              </optgroup>
            ))}
          </select>
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-medium sm:px-1">
          Spending only
          <span className="relative inline-flex">
            <input
              className="peer sr-only"
              defaultChecked={filters.spendingOnly}
              name="spending"
              type="checkbox"
              value="1"
            />
            <span
              aria-hidden="true"
              className="h-6 w-10 rounded-full bg-muted ring-1 ring-border ring-inset transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
            />
            <span
              aria-hidden="true"
              className="absolute top-1 left-1 size-4 rounded-full bg-muted-foreground shadow transition-transform peer-checked:translate-x-4 peer-checked:bg-primary-foreground"
            />
          </span>
        </label>

        <div className="mt-1 flex items-center gap-2 sm:mt-0">
          {active > 0 || filters.q ? (
            <Link
              className="inline-flex h-10 flex-1 items-center justify-center rounded-full border border-input px-4 text-sm font-medium sm:flex-none sm:border-0 sm:px-2 sm:text-muted-foreground sm:hover:text-foreground"
              onClick={() => setOpen(false)}
              replace
              to={clearHref}
            >
              Clear
            </Link>
          ) : null}
          <button
            className="h-10 flex-[2] rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground sm:flex-none"
            type="submit"
          >
            <span className="sm:hidden">Show results</span>
            <span className="hidden sm:inline">Apply</span>
          </button>
        </div>
      </section>
    </Form>
  );
}
