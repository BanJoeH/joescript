import {
  ChevronDown,
  ClipboardList,
  type LucideIcon,
  Settings,
  UtensilsCrossed,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigationType, useParams, useRouteLoaderData } from "react-router";

import { Link } from "~/components/link";
import { PantriBrand } from "~/components/pantri-brand";
import { SettingsSheet } from "~/components/settings-sheet";
import { DockActionSlot, HeaderBackSlot } from "~/components/shell-slot";
import {
  type HomeTab,
  HomeTabScrollProvider,
  useHomeTabScroll,
  useMainScrollPaneRef,
} from "~/lib/home-tab-scroll";
import { settleHomeTabSwitch, switchHomeTab, useHomeTab } from "~/lib/home-tab-switch";
import { hidesPhoneDock, pantryPath, usesWideLayout } from "~/lib/pantry-path";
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

/**
 * A home tab's link: on Menu or Recipes it switches tabs at once (the URL follows), and
 * on the tab already showing it scrolls back to the top. Elsewhere it's a plain link.
 */
function useHomeTabLink({ href, exact, tab }: Pick<PantryNavItem, "href" | "exact" | "tab">) {
  const location = useLocation();
  const params = useParams();
  const homeTabScroll = useHomeTabScroll();
  const pantryId = params.pantryId;
  const showing = useHomeTab(pantryId);
  const isActive = showing ? showing === tab : isNavItemActive(location, { href, exact, tab });

  const onClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!showing || !pantryId) return;
    if (showing === tab) {
      event.preventDefault();
      homeTabScroll?.scrollToTop(tab);
      return;
    }
    // A plain click only: a new tab or window leaves this page as it is.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    switchHomeTab(pantryId, tab);
  };

  return { isActive, onClick };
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
  const { isActive, onClick } = useHomeTabLink({ href, exact, tab });

  return (
    <Link
      aria-current={isActive ? "page" : undefined}
      className={topNavClassName(isActive)}
      onClick={onClick}
      prefetch="viewport"
      to={href}
    >
      {label}
    </Link>
  );
}

/**
 * Floating dock (phones): the current page is labelled on a saffron pill, the rest are
 * icons. The pill is one shared element behind the items (DockPill), so it slides and
 * resizes between them while the labels open and close.
 */
function dockItemClassName(isActive: boolean) {
  return cn(
    "relative inline-flex h-12 items-center justify-center rounded-full text-sm font-semibold transition-[color,padding] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
    isActive
      ? "pl-3.5 pr-4.5 text-primary-foreground"
      : "px-4 text-muted-foreground hover:text-foreground",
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
      {/* The label opens from nothing as the item becomes current (max-width: the dock's
          labels are all well under 5rem). */}
      <span
        aria-hidden={!isActive}
        className={cn(
          "overflow-hidden whitespace-nowrap transition-[max-width,margin-left,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
          isActive ? "ml-2 max-w-20 opacity-100" : "ml-0 max-w-0 opacity-0",
        )}
      >
        {label}
      </span>
    </>
  );
}

/**
 * The saffron pill behind the dock's current item. It follows that item's box: as the
 * labels open and close, every resize moves it on, and its own transition smooths the
 * jump from one item to the next into a slide.
 */
function DockPill() {
  const pillRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    // The dock's nav, read from the pill itself: a child's effects run before its
    // parent's ref is attached.
    const pill = pillRef.current;
    const nav = pill?.parentElement;
    if (!nav || !pill) return;
    let placed = false;
    const place = () => {
      const current = nav.querySelector<HTMLElement>("[data-dock-current]");
      if (!current) {
        pill.style.opacity = "0";
        return;
      }
      // The first placement lands without sliding in from nowhere.
      if (!placed) pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.width = `${current.offsetWidth}px`;
      pill.style.transform = `translateX(${current.offsetLeft}px)`;
      if (!placed) {
        pill.getBoundingClientRect();
        pill.style.transition = "";
        placed = true;
      }
    };
    place();
    const observer = new ResizeObserver(place);
    for (const item of nav.children) observer.observe(item);
    const mutations = new MutationObserver(place);
    mutations.observe(nav, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-dock-current"],
    });
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, []);

  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 h-12 rounded-full bg-primary transition-[transform,width] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
      ref={pillRef}
    />
  );
}

function DockLink({ href, label, exact, icon, tab }: PantryNavItem) {
  const { isActive, onClick } = useHomeTabLink({ href, exact, tab });

  return (
    <Link
      aria-current={isActive ? "page" : undefined}
      aria-label={isActive ? undefined : label}
      className={dockItemClassName(isActive)}
      data-dock-current={isActive ? "" : undefined}
      onClick={onClick}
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

  return (
    <div
      className="pantri-page flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto md:gap-6"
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
  const pantryId = params.pantryId ?? pantryData?.pantryId;
  // The in-the-shop list is a focused, full-screen page with its own back link.
  const inShop = pantryId
    ? location.pathname.replace(/\/$/, "") === pantryPath(pantryId, "shopping/sorted")
    : false;
  const navItems = pantryId && !inShop ? getPantryNavItems(pantryId) : null;
  // A recipe and its form are pages for one job: on a phone the dock gives way to their
  // own floating bar (cook mode, Save). You leave them with the back link.
  const dock =
    navItems && pantryId && !hidesPhoneDock(location.pathname, pantryId) ? navItems : null;
  // A page's main action (Start shopping) can join the top of the dock as one panel.
  const [actionSlot, setActionSlot] = useState<HTMLDivElement | null>(null);
  const [actionShown, setActionShown] = useState(false);
  // A copy of the action left behind by a page that's gone, shown while the row closes.
  const [actionGhost, setActionGhost] = useState<Node | null>(null);
  const dockAction = useMemo(
    () => ({
      node: dock ? actionSlot : null,
      setShown: (shown: boolean) => {
        setActionShown(shown);
        if (shown) setActionGhost(null);
      },
      leave: setActionGhost,
    }),
    [dock, actionSlot],
  );
  useEffect(() => {
    if (!actionGhost) return;
    // Until the row has closed: its 150ms delay and 560ms close, with a little to spare.
    const timer = window.setTimeout(() => setActionGhost(null), 760);
    return () => window.clearTimeout(timer);
  }, [actionGhost]);
  // Without the dock (a recipe, its form, In the shop), the page's back link moves into
  // the fixed header on a phone.
  const [backSlot, setBackSlot] = useState<HTMLDivElement | null>(null);
  const [backShown, setBackShown] = useState(false);
  const headerBack = useMemo(
    () => ({ node: pantryId && !dock ? backSlot : null, setShown: setBackShown }),
    [pantryId, dock, backSlot],
  );
  // Planning and recipe pages widen on desktop; everything else keeps the phone column.
  const wide = pantryId ? usesWideLayout(location.pathname, pantryId) : false;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsActive = settingsOpen || location.pathname.includes("/settings");
  // A tab switch shown ahead of its URL ends when the URL catches up with it, or goes
  // somewhere else.
  const navigationType = useNavigationType();
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each new location
  useEffect(() => {
    settleHomeTabSwitch(location.pathname, pantryId, navigationType === "POP");
  }, [location.key]);

  return (
    <div
      className={cn(
        // Pinned to the visible viewport, the same box the fixed dock uses. A full-height
        // (dvh) shell can extend under the system bars on some phones, hiding the last row.
        // overflow-clip, not hidden: a hidden box can still be scrolled by the browser
        // (focus, scrollIntoView), which slid the whole page out of view after a tick.
        "fixed inset-0 mx-auto flex w-full max-w-180 flex-col overflow-clip px-[2.5%] pt-0",
        wide && "lg:max-w-295 lg:px-8",
        "gap-4 md:gap-6",
        // With the phone dock, pages scroll under it: the shell stops at the screen's edge and
        // each scrolling pane ends with room for the dock (app.css, .pantri-dock-shell).
        // --fixed-bottom-bar lifts sticky bars (save, Start shopping, cook mode) above it.
        // Without the dock (a recipe, its form), the pages still scroll to the screen's edge.
        navItems ? "pantri-dock-shell pb-0 md:pb-6 md:[--fixed-bottom-bar:0px]" : "pb-4 md:pb-6",
        // It doesn't change as the dock's action opens and closes: a change here restyles
        // and lays out every page under it, which held up each Menu/Recipes switch. The
        // Menu makes the extra room for Start shopping itself (StartShopping).
        navItems &&
          (!dock
            ? "[--fixed-bottom-bar:env(safe-area-inset-bottom)]"
            : "[--fixed-bottom-bar:calc(5.5rem+env(safe-area-inset-bottom))]"),
      )}
    >
      <header
        className={cn(
          "z-30 mx-[-2.5%] flex shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-[2.5%] py-3 backdrop-blur-sm md:h-15 md:py-0",
          wide && "lg:-mx-8 lg:px-8",
        )}
      >
        <div className="min-w-0 empty:hidden md:hidden" ref={setBackSlot} />
        <h1 className={cn(backShown && "max-md:hidden")}>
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

      <HeaderBackSlot.Provider value={headerBack}>
        <DockActionSlot.Provider value={dockAction}>
          <MainScrollPane>{children}</MainScrollPane>
        </DockActionSlot.Provider>
      </HeaderBackSlot.Provider>

      {dock ? (
        <div
          className={cn(
            "fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 flex-col rounded-[1.875rem] border border-border bg-card/85 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.5)] backdrop-blur-md md:hidden",
          )}
        >
          {/* The page's action grows out of the top of the dock: the row opens from nothing
              (grid rows 0fr to 1fr) while the button, centred in it, opens from a line across
              its middle, up and down to full height (clip-path), and back on the way out. */}
          <div
            className={cn(
              "grid transition-[grid-template-rows,margin-bottom] duration-[560ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
              // Opening: the row first, the button after. Closing: the button first, then the row.
              actionShown ? "mb-1.5 grid-rows-[1fr]" : "mb-0 grid-rows-[0fr] delay-150",
            )}
            inert={!actionShown}
          >
            <div
              className={cn(
                "flex min-h-0 flex-col justify-center overflow-hidden transition-[clip-path] duration-[600ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
                actionShown
                  ? "delay-150 [clip-path:inset(0_round_1.25rem)]"
                  : "[clip-path:inset(50%_0_round_999px)]",
              )}
            >
              <div ref={setActionSlot} />
              {actionGhost ? (
                <div aria-hidden ref={(element) => element?.replaceChildren(actionGhost)} />
              ) : null}
            </div>
          </div>
          <nav aria-label="Pantry" className="relative flex items-center justify-center gap-1">
            <DockPill />
            {dock.map((item) => (
              <DockLink key={item.href} {...item} />
            ))}
            <button
              aria-label={settingsActive ? undefined : "Settings"}
              className={dockItemClassName(settingsActive)}
              data-dock-current={settingsActive ? "" : undefined}
              onClick={() => setSettingsOpen(true)}
              type="button"
            >
              <DockContent icon={Settings} isActive={settingsActive} label="Settings" />
            </button>
          </nav>
        </div>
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
      <AppShellContent>{children}</AppShellContent>
    </HomeTabScrollProvider>
  );
}
