import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { cn } from "~/lib/utils";

export type MenuItem =
  | {
      label: ReactNode;
      icon?: ReactNode;
      destructive?: boolean;
      onSelect: () => void;
    }
  | {
      label: ReactNode;
      icon?: ReactNode;
      href: string;
      external?: boolean;
    };

const ITEM_CLASS =
  "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium outline-none hover:bg-accent focus-visible:bg-accent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground";

/**
 * A button that opens a small list of actions. Arrow keys move between items,
 * Escape and outside taps close it and return focus to the button.
 */
export function Menu({
  label,
  trigger,
  items,
  triggerClassName,
}: {
  /** Accessible name for the trigger button. */
  label: string;
  trigger: ReactNode;
  items: MenuItem[];
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  function menuItems() {
    return Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  }

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const all = menuItems();
    const index = all.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = (index + 1) % all.length;
    else if (event.key === "ArrowUp") next = (index - 1 + all.length) % all.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = all.length - 1;
    else if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    } else if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (next != null) {
      event.preventDefault();
      all[next]?.focus();
    }
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        className={triggerClassName}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        ref={triggerRef}
        type="button"
      >
        {trigger}
      </button>
      {open ? (
        <div
          aria-label={label}
          className="absolute top-full right-0 z-40 mt-2 min-w-52 rounded-xl border border-border bg-card p-1.5 text-card-foreground shadow-lg animate-in fade-in zoom-in-95 duration-100"
          id={menuId}
          onKeyDown={onMenuKeyDown}
          ref={menuRef}
          role="menu"
        >
          {items.map((item, index) =>
            "href" in item ? (
              <a
                className={ITEM_CLASS}
                href={item.href}
                // biome-ignore lint/suspicious/noArrayIndexKey: static list built per render
                key={index}
                onClick={() => close(false)}
                rel={item.external ? "noreferrer" : undefined}
                role="menuitem"
                tabIndex={-1}
                target={item.external ? "_blank" : undefined}
              >
                {item.icon}
                {item.label}
              </a>
            ) : (
              <button
                className={cn(
                  ITEM_CLASS,
                  item.destructive && "text-destructive [&_svg]:text-destructive",
                )}
                // biome-ignore lint/suspicious/noArrayIndexKey: static list built per render
                key={index}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                role="menuitem"
                tabIndex={-1}
                type="button"
              >
                {item.icon}
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
