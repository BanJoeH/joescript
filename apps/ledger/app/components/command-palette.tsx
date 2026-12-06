import { ArrowRight, ListFilter, type LucideIcon, Search, Store, Tag } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useFetcher, useNavigate } from "react-router";

import { cn } from "~/lib/utils";
import { PAGES, type SearchEntry, type SearchKind, searchEntries } from "~/services/quick-search";

const ICONS: Record<SearchKind, LucideIcon> = {
  page: ArrowRight,
  rule: ListFilter,
  category: Tag,
  payee: Store,
};

type CommandPaletteProps = { open: boolean; onClose: () => void };

/**
 * ⌘K: jump to a page, rule, category or payee. The index loads once, on first
 * open, from `/search`; filtering happens here as you type.
 */
export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const fetcher = useFetcher<{ entries: SearchEntry[] }>();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      setQuery("");
      setActive(0);
      element.showModal();
      input.current?.focus();
      if (fetcher.state === "idle" && !fetcher.data) fetcher.load("/search");
    } else if (!open && element.open) {
      element.close();
    }
  }, [open, fetcher]);

  const groups = useMemo(
    () => searchEntries([...PAGES, ...(fetcher.data?.entries ?? [])], query),
    [fetcher.data, query],
  );
  const flat = groups.flatMap((group) => group.entries);
  const current = Math.min(active, Math.max(0, flat.length - 1));
  const optionId = (index: number) => `${listId}-${index}`;

  useEffect(() => {
    document.getElementById(optionId(current))?.scrollIntoView({ block: "nearest" });
  });

  function go(entry: SearchEntry | undefined) {
    if (!entry) return;
    onClose();
    navigate(entry.to, { viewTransition: entry.kind !== "rule" });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + flat.length) % Math.max(1, flat.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(flat[current]);
    }
  }

  let position = -1;
  return (
    <dialog
      aria-label="Search Ledger"
      className="fixed inset-x-0 top-3 m-0 mx-auto w-[min(36rem,calc(100%-1.5rem))] overflow-hidden rounded-3xl border border-border bg-popover p-0 text-foreground shadow-[0_24px_60px_rgba(20,22,26,0.28)] backdrop:bg-black/40 backdrop:backdrop-blur-[2px] sm:top-[12vh]"
      onClose={onClose}
      onMouseDown={(event) => {
        // A press on the backdrop lands on the dialog itself, outside the panel.
        if (event.target === event.currentTarget) onClose();
      }}
      ref={dialog}
    >
      <div className="flex items-center gap-3 border-b border-border px-4">
        <Search aria-hidden="true" className="shrink-0 text-muted-foreground" size={18} />
        <input
          aria-activedescendant={flat.length > 0 ? optionId(current) : undefined}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded="true"
          autoComplete="off"
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search pages, rules, payees…"
          ref={input}
          role="combobox"
          spellCheck={false}
          value={query}
        />
        <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground sm:block">
          esc
        </kbd>
      </div>
      <div className="max-h-[min(60vh,28rem)] overflow-y-auto p-2" id={listId} role="listbox">
        {groups.map((group) => (
          // biome-ignore lint/a11y/useSemanticElements: an option group inside a listbox, not a form fieldset.
          <div aria-label={group.title} key={group.kind} role="group">
            <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {group.title}
            </p>
            {group.entries.map((entry) => {
              position += 1;
              const index = position;
              const Icon = ICONS[entry.kind];
              const selected = index === current;
              return (
                <div
                  aria-selected={selected}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-sm",
                    selected && "bg-accent",
                  )}
                  id={optionId(index)}
                  key={`${entry.kind}:${entry.to}`}
                  onClick={() => go(entry)}
                  onKeyDown={() => undefined}
                  onMouseMove={() => setActive(index)}
                  role="option"
                  tabIndex={-1}
                >
                  <span
                    aria-hidden="true"
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
                  >
                    <Icon size={15} strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{entry.label}</span>
                    {entry.detail ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {entry.detail}
                      </span>
                    ) : null}
                  </span>
                  {selected ? (
                    <kbd className="hidden text-xs text-muted-foreground sm:block">↵</kbd>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
        {flat.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {fetcher.state === "loading" ? "Loading…" : `Nothing matches “${query.trim()}”.`}
          </p>
        ) : null}
      </div>
      <p className="hidden border-t border-border px-4 py-2 text-[11px] text-muted-foreground sm:block">
        ↑↓ to move · ↵ to open · payees and categories cover the last 12 months
      </p>
    </dialog>
  );
}
