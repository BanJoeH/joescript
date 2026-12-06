import {
  ChevronDown,
  ClipboardList,
  type LucideIcon,
  Settings,
  UtensilsCrossed,
} from "lucide-react";
import { useCallback, useState } from "react";
import { useLocation, useParams, useRouteLoaderData } from "react-router";

import { Link } from "~/components/link";
import { PantriBrand } from "~/components/pantri-brand";
import { SettingsSheet } from "~/components/settings-sheet";
import { CookFocusProvider, useCookFocus } from "~/lib/cook-focus";
import {
  type HomeTab,
  HomeTabScrollProvider,
  useHomeTabScroll,
  useMainScrollPaneRef,
} from "~/lib/home-tab-scroll";
import { pantryPath, usesWideLayout } from "~/lib/pantry-path";
import { openedFromMenu } from "~/lib/recipe-back-link";
import { useRememberedScroll } from "~/lib/scroll-memory";
import { cn } from "~/lib/utils";

import type { Route as PantryRoute } from "../routes/+types/pantry";

type PantryNavItem = {
  href: string;
  label: string;
  exact: boolean;
  icon: LucideIcon;
  tab: HomeTab;
};

function getPantryNavItems(pantryId: string): PantryNavItem[] {
  return [
    {
      href: pantryPath(pantryId, "shopping"),
      label: "Menu",
      exact: false,
      icon: ClipboardList,
      tab: "shopping",
    },
    {
      href: pantryPath(pantryId, "recipes"),
      label: "Recipes",
      exact: false,
      icon: UtensilsCrossed,
      tab: "recipes",
    },
  ];
}

function isNavItemActive(
  location: { pathname: string; state: unknown },
  { href, exact, tab }: Pick<PantryNavItem, "href" | "exact" | "tab">,
) {
  const { pathname } = location;
  // A recipe opened from the Menu stays in the Menu tab, as its back link says.
  if (openedFromMenu(location.state) && /\/recipes\/[^/]+/.test(pathname)) {
    return tab === "shopping";
  }
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isOnNavBaseRoute(pathname: string, href: string) {
  return pathname === href;
}

function topNavClassName(isActive: boolean) {
  return cn(
    "-mb-px inline-flex items-center gap-2 self-stretch border-b-2 px-1 pt-0.5 text-sm font-semibold transition-colors",
    isActive
      ? "border-primary text-primary"
      : "border-transparent text-muted-foreground hover:text-foreground",
  );
}

function TopNavLink({ href, label, exact, tab }: PantryNavItem) {
  const location = useLocation();
  const homeTabScroll = useHomeTabScroll();
  const isActive = isNavItemActive(location, { href, exact, tab });
  const isOnBaseRoute = isOnNavBaseRoute(location.pathname, href);

  return (
    <Link
      aria-current={isActive ? "page" : undefined}
      className={topNavClassName(isActive)}
      onClick={(event) => {
        if (isOnBaseRoute) {
          event.preventDefault();
          homeTabScroll?.scrollToTop(tab);
        }
      }}
      prefetch="viewport"
      to={href}
    >
      {label}
    </Link>
  );
}

/** Floating dock (phones): the current page is a labelled saffron pill, the rest are icons. */
function dockItemClassName(isActive: boolean) {
  return cn(
    "inline-flex h-12 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    isActive
      ? "bg-primary pl-3.5 pr-4.5 text-primary-foreground"
      : "w-13 text-muted-foreground hover:text-foreground",
  );
}

function DockContent({
  icon: Icon,
  label,
  isActive,
}: {
  icon: LucideIcon;
  label: string;
  isActive: boolean;
}) {
  return (
    <>
      <Icon aria-hidden className="size-5 shrink-0" strokeWidth={isActive ? 2.25 : 2} />
      {isActive ? <span>{label}</span> : null}
    </>
  );
}

function DockLink({ href, label, exact, icon, tab }: PantryNavItem) {
  const location = useLocation();
  const homeTabScroll = useHomeTabScroll();
  const isActive = isNavItemActive(location, { href, exact, tab });
  const isOnBaseRoute = isOnNavBaseRoute(location.pathname, href);

  return (
    <Link
      aria-current={isActive ? "page" : undefined}
      aria-label={isActive ? undefined : label}
      className={dockItemClassName(isActive)}
      onClick={(event) => {
        if (isOnBaseRoute) {
          event.preventDefault();
          homeTabScroll?.scrollToTop(tab);
        }
      }}
      prefetch="viewport"
      to={href}
    >
      <DockContent icon={icon} isActive={isActive} label={label} />
    </Link>
  );
}

function MainScrollPane({ children }: { children: React.ReactNode }) {
  const registerPane = useMainScrollPaneRef();
  const location = useLocation();
  // Keyed by history entry: Back returns to where you were, a fresh visit starts at the top.
  const rememberScroll = useRememberedScroll(`main:${location.key}`);
  const paneRef = useCallback(
    (node: HTMLDivElement | null) => {
      registerPane(node);
      rememberScroll(node);
    },
    [registerPane, rememberScroll],
  );
  const cookFocus = useCookFocus();
  const focused = cookFocus?.focused ?? false;

  return (
    <div
      className={cn(
        "pantri-page flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden",
        focused ? "overflow-hidden" : "gap-4 overflow-y-auto md:gap-6",
      )}
      ref={paneRef}
    >
      {children}
    </div>
  );
}

function AppShellContent({ children }: { children: React.ReactNode }) {
  const pantryData = useRouteLoaderData<PantryRoute.ComponentProps["loaderData"]>("routes/pantry");
  const params = useParams();
  const location = useLocation();
  const cookFocus = useCookFocus();
  const focused = cookFocus?.focused ?? false;
  const pantryId = params.pantryId ?? pantryData?.pantryId;
  // The in-the-shop list is a focused, full-screen page with its own back link.
  const inShop = pantryId
    ? location.pathname.replace(/\/$/, "") === pantryPath(pantryId, "shopping/sorted")
    : false;
  const navItems = pantryId && !focused && !inShop ? getPantryNavItems(pantryId) : null;
  // Planning and recipe pages widen on desktop; everything else keeps the phone column.
  const wide = pantryId ? usesWideLayout(location.pathname, pantryId) : false;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsActive = settingsOpen || location.pathname.includes("/settings");

  return (
    <div
      className={cn(
        // Pinned to the visible viewport, the same box the fixed dock uses. A full-height
        // (dvh) shell can extend under the system bars on some phones, hiding the last row.
        // overflow-clip, not hidden: a hidden box can still be scrolled by the browser
        // (focus, scrollIntoView), which slid the whole page out of view after a tick.
        "fixed inset-0 mx-auto flex w-full max-w-180 flex-col overflow-clip px-[2.5%] pt-0",
        wide && "lg:max-w-295 lg:px-8",
        focused ? "gap-0 pb-[env(safe-area-inset-bottom)]" : "gap-4 md:gap-6",
        !focused &&
          (navItems ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6" : "pb-4 md:pb-6"),
      )}
    >
      {!focused ? (
        <header
          className={cn(
            "z-30 mx-[-2.5%] flex shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-[2.5%] py-3 backdrop-blur-sm md:h-15 md:py-0",
            wide && "lg:-mx-8 lg:px-8",
          )}
        >
          <h1>
            <Link to={pantryId ? pantryPath(pantryId, "shopping") : "/pantries"}>
              <PantriBrand titleClassName="text-base" />
            </Link>
          </h1>
          {navItems ? (
            <nav
              aria-label="Pantry"
              className="hidden min-w-0 items-center gap-6 self-stretch md:ml-8 md:flex"
            >
              {navItems.map((item) => (
                <TopNavLink key={item.href} {...item} />
              ))}
              <button
                className={topNavClassName(settingsActive)}
                onClick={() => setSettingsOpen(true)}
                type="button"
              >
                Settings
              </button>
            </nav>
          ) : null}
          {pantryData?.pantryName ? (
            <Link
              aria-label={`${pantryData.pantryName}, switch pantry`}
              className="ml-auto inline-flex h-9 min-w-0 max-w-[55%] shrink-0 items-center md:max-w-60 gap-1.5 rounded-full border border-border bg-card pl-3 pr-2.5 text-sm font-medium text-foreground hover:border-muted-foreground"
              to="/pantries"
            >
              <span className="truncate">{pantryData.pantryName}</span>
              <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          ) : null}
        </header>
      ) : null}

      <MainScrollPane>{children}</MainScrollPane>

      {navItems ? (
        <nav
          aria-label="Pantry"
          className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-card/85 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.5)] backdrop-blur-md md:hidden"
        >
          {navItems.map((item) => (
            <DockLink key={item.href} {...item} />
          ))}
          <button
            aria-label={settingsActive ? undefined : "Settings"}
            className={dockItemClassName(settingsActive)}
            onClick={() => setSettingsOpen(true)}
            type="button"
          >
            <DockContent icon={Settings} isActive={settingsActive} label="Settings" />
          </button>
        </nav>
      ) : null}

      {pantryId ? (
        <SettingsSheet
          onOpenChange={setSettingsOpen}
          open={settingsOpen}
          pantryId={pantryId}
          pantryName={pantryData?.pantryName ?? undefined}
        />
      ) : null}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <HomeTabScrollProvider>
      <CookFocusProvider>
        <AppShellContent>{children}</AppShellContent>
      </CookFocusProvider>
    </HomeTabScrollProvider>
  );
}
