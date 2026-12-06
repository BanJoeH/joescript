import {
  CircleAlert,
  LayoutDashboard,
  List,
  ListFilter,
  LogOut,
  type LucideIcon,
  Repeat,
  Search,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Form, Link, NavLink } from "react-router";

import { CommandPalette } from "~/components/command-palette";
import { LedgerBrand } from "~/components/ledger-brand";
import { PageSkeleton, ProgressBar, usePageLoading } from "~/components/page-skeleton";
import { ThemeToggle } from "~/components/theme-toggle";
import { cn } from "~/lib/utils";

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };

export const navItems: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/transactions", label: "Transactions", icon: List },
  { to: "/recurring", label: "Recurring", icon: Repeat },
  { to: "/rules", label: "Rules", icon: ListFilter },
  { to: "/settings", label: "Settings", icon: Settings },
];

type AppShellProps = {
  children: React.ReactNode;
  user: { name: string; email: string };
  sync: { label: string; stale: boolean; canOpen: boolean };
};

/** Last sync, quiet when fresh and red with an icon once a daily run is missed. */
function SyncStatus({ sync }: { sync: AppShellProps["sync"] }) {
  const content = (
    <>
      {sync.stale ? (
        <CircleAlert aria-hidden="true" size={14} strokeWidth={2.25} />
      ) : (
        <span aria-hidden="true" className="size-2 rounded-full bg-[var(--delta-good)]" />
      )}
      <span>
        {sync.label}
        {sync.stale ? " · overdue" : ""}
      </span>
    </>
  );
  const className = cn(
    "flex items-center gap-2 rounded-full px-1 text-xs",
    sync.stale ? "font-semibold text-[var(--delta-bad)]" : "text-muted-foreground",
  );
  return sync.canOpen ? (
    <Link className={cn(className, "hover:underline")} to="/sync">
      {content}
    </Link>
  ) : (
    <p className={className}>{content}</p>
  );
}

function initialOf(user: AppShellProps["user"]) {
  return (user.name || user.email).trim().charAt(0).toUpperCase() || "?";
}

/** ⌘K on Apple devices, Ctrl K elsewhere; blank until known, so hydration matches. */
function useShortcutLabel() {
  const [label, setLabel] = useState("");
  useEffect(() => {
    setLabel(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K");
  }, []);
  return label;
}

export function AppShell({ children, user, sync }: AppShellProps) {
  const [searching, setSearching] = useState(false);
  const loading = usePageLoading();
  const shortcut = useShortcutLabel();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearching((open) => !open);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-dvh bg-background md:flex">
      <aside className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-card">
        <div className="flex flex-1 flex-col gap-8 p-5">
          <LedgerBrand />
          <div className="flex flex-col gap-3">
            <button
              className="flex h-10 items-center gap-2.5 rounded-full border border-border bg-background px-3.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              onClick={() => setSearching(true)}
              type="button"
            >
              <Search aria-hidden="true" size={16} />
              <span className="flex-1 text-left">Search</span>
              {shortcut ? (
                <kbd className="rounded-md border border-border bg-card px-1.5 text-[11px]">
                  {shortcut}
                </kbd>
              ) : null}
            </button>
            <nav aria-label="Main" className="flex flex-col gap-1">
              {navItems.map((item) => (
                <NavLink
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                      isActive &&
                        "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
                    )
                  }
                  end={item.end ?? false}
                  key={item.to}
                  to={item.to}
                  viewTransition
                >
                  <item.icon absoluteStrokeWidth size={18} strokeWidth={1.75} />
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
        <div className="flex flex-col gap-3 border-t border-border p-4">
          <SyncStatus sync={sync} />
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold"
            >
              {initialOf(user)}
            </span>
            <span className="min-w-0 flex-1">
              {user.name ? (
                <span className="block truncate text-sm font-semibold">{user.name}</span>
              ) : null}
              <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
            </span>
            <Form action="/logout" method="post">
              <button
                aria-label="Sign out"
                className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Sign out"
                type="submit"
              >
                <LogOut size={16} strokeWidth={1.75} />
              </button>
            </Form>
          </div>
          <ThemeToggle className="self-start rounded-full" />
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-32 pt-5 sm:px-5 md:pb-10 md:pt-8">
          {loading.skeleton ? <PageSkeleton dashboard={loading.skeleton.dashboard} /> : null}
          {/* Kept mounted while the placeholder shows, so a cancelled load loses nothing. */}
          <div className={loading.skeleton ? "hidden" : undefined}>{children}</div>
        </main>
        {loading.busy ? <ProgressBar /> : null}
        <CommandPalette onClose={() => setSearching(false)} open={searching} />

        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
        >
          <div className="mx-auto flex max-w-md items-center gap-2">
            <ul className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-full border border-border bg-card/90 p-1.5 shadow-[0_8px_30px_rgba(20,22,26,0.18)] backdrop-blur-xl">
              {navItems.map((item) => (
                <li className="flex min-w-0 justify-center" key={item.to}>
                  <NavLink
                    aria-label={item.label}
                    className={({ isActive }) =>
                      cn(
                        "flex h-11 items-center justify-center gap-2 rounded-full px-3.5 text-sm font-semibold text-muted-foreground transition-all",
                        isActive && "bg-primary px-4 text-primary-foreground",
                      )
                    }
                    end={item.end ?? false}
                    to={item.to}
                    viewTransition
                  >
                    {({ isActive }) => (
                      <>
                        <item.icon absoluteStrokeWidth size={20} strokeWidth={1.75} />
                        {isActive ? <span className="truncate">{item.label}</span> : null}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
            <button
              aria-label="Search"
              className="grid size-14 shrink-0 place-items-center rounded-full border border-border bg-card/90 text-foreground shadow-[0_8px_30px_rgba(20,22,26,0.18)] backdrop-blur-xl"
              onClick={() => setSearching(true)}
              type="button"
            >
              <Search aria-hidden="true" size={20} strokeWidth={1.9} />
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
