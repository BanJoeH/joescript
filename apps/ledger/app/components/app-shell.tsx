import { LayoutDashboard, List, ListFilter, type LucideIcon, Repeat, Settings } from "lucide-react";
import { NavLink } from "react-router";

import { LedgerBrand } from "~/components/ledger-brand";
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
};

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-background md:flex">
      <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-card">
        <div className="flex flex-1 flex-col gap-8 p-5">
          <LedgerBrand />
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => (
              <NavLink
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                    isActive && "bg-primary-soft text-primary",
                  )
                }
                end={item.end ?? false}
                key={item.to}
                to={item.to}
              >
                <item.icon absoluteStrokeWidth size={20} strokeWidth={1.75} />
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 sm:px-5 md:pb-10 md:pt-8">
          {children}
        </main>

        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur md:hidden">
          <ul className="mx-auto flex max-w-xl items-stretch justify-around px-2 pb-[env(safe-area-inset-bottom)]">
            {navItems.map((item) => (
              <li className="flex-1" key={item.to}>
                <NavLink
                  className={({ isActive }) =>
                    cn(
                      "flex flex-col items-center gap-1 px-2 py-3 text-[11px] font-medium text-muted-foreground",
                      isActive && "text-primary",
                    )
                  }
                  end={item.end ?? false}
                  to={item.to}
                >
                  <item.icon absoluteStrokeWidth size={20} strokeWidth={1.75} />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
